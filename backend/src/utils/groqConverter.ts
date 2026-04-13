import Groq from 'groq-sdk';
import { ParsedStep } from './bddParser';
import { Page } from 'playwright';

// Lazy-initialize Groq client to ensure env vars are loaded first
let groqClient: Groq | null = null;

function getGroqClient(): Groq {
  if (!groqClient) {
    groqClient = new Groq({
      apiKey: process.env.GROQ_API_KEY || '',
    });
  }
  return groqClient;
}

export interface DOMSnapshot {
  url: string;
  title: string;
  buttons: Array<{ text: string; selector: string }>;
  links: Array<{ text: string; url: string; selector: string }>;
  inputs: Array<{ placeholder?: string; type?: string; selector: string }>;
  selects: Array<{ label?: string; selector: string }>;
  pageText: string; // First 2000 chars of page text
}

export interface ActionIntent {
  action: string; // navigate, click, fill, type, wait, assert, search, press
  target?: string; // element/field name
  value?: string; // text to input or value
  confidence: number; // 0-1
  reasoning: string;
}

/**
 * Convert plain English to Playwright action using LLM with page context
 * Similar to GitHub Copilot's Playwright MCP approach - with fallback
 */
export async function convertPlainEnglishToAction(
  plainEnglish: string,
  page?: Page
): Promise<ActionIntent> {
  if (!process.env.GROQ_API_KEY) {
    console.warn('⚠️  Groq API key not set, using fallback parser');
    return parseWithFallback(plainEnglish);
  }

  try {
    console.log(`🤖 Calling Groq LLM for: "${plainEnglish}"`);

    // Get page context if available
    let pageContext = '';
    if (page) {
      try {
        const url = page.url();
        const title = await page.title();
        pageContext = `\nCurrent Page: ${title}
URL: ${url}`;
      } catch (e) {
        // Silently ignore context errors
      }
    }

    const systemPrompt = `You are GitHub Copilot's Playwright test automation assistant.
Convert natural language instructions to precise Playwright actions.

ACTION TYPES: navigate, click, fill, search, type, press, wait, assert

RESPOND WITH CLEAN JSON ONLY (no markdown, no text):
{"action":"...","target":"...","value":"...","confidence":0.0,"reasoning":"..."}`;

    const userPrompt = `Instruction: "${plainEnglish}"${pageContext}

Return JSON:`;

    const message = await getGroqClient().chat.completions.create({
      model: 'openai/gpt-oss-120b',
      max_tokens: 1500,
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    });

    const responseText = message.choices[0].message.content || '';
    console.log(`📝 LLM Response: ${responseText}`);

    // Parse JSON - handle various formats
    let jsonText = responseText.trim();
    if (jsonText.includes('```')) {
      const match = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (match) jsonText = match[1];
    }

    const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.warn(`⚠️  LLM parsing failed, falling back. Response: ${responseText.substring(0, 100)}`);
      return parseWithFallback(plainEnglish);
    }

    const parsed = JSON.parse(jsonMatch[0]);
    const result: ActionIntent = {
      action: String(parsed.action || 'unknown').toLowerCase(),
      target: parsed.target ? String(parsed.target).toLowerCase() : '',
      value: parsed.value ? String(parsed.value) : '',
      confidence: Math.min(1, Math.max(0, Number(parsed.confidence) || 0.5)),
      reasoning: parsed.reasoning || 'LLM-converted',
    };

    console.log(`✅ LLM: ${result.action} (${result.confidence.toFixed(2)} confidence)`);
    return result;
  } catch (error) {
    console.error(`❌ LLM Error: ${error instanceof Error ? error.message : String(error)}`);
    console.log('⏮️  Falling back to regex parser');
    return parseWithFallback(plainEnglish);
  }
}

/**
 * FALLBACK: Parse using reliable regex patterns (like GitHub Copilot MCP's internal patterns)
 */
export function parseWithFallback(plainEnglish: string): ActionIntent {
  console.log(`⏮️  Using regex fallback for: "${plainEnglish}"`);
  
  const text = plainEnglish.toLowerCase().trim();

  // 1. Navigate patterns  
  if (text.match(/^(?:navigate|go|visit|open|load|goto|browse|load page|open page)\s+(?:to\s+)?/i)) {
    const urlMatch = plainEnglish.match(/https?:\/\/[^\s]+|www\.[^\s]+|[a-z0-9]+\.[a-z]{2,}[^\s]*|["']([^"']+)["']/i);
    if (urlMatch) {
      let url = urlMatch[1] || urlMatch[0];
      if (!url.startsWith('http')) url = 'https://' + url;
      console.log(`✓ Navigate detected: ${url}`);
      return { action: 'navigate', value: url, confidence: 0.95, reasoning: 'Navigate pattern matched' };
    }
  }

  // 2a. Press key patterns - ENHANCED
  if (text.match(/(?:press|hit|push|key|press.*key|hit.*key|push.*key)/i)) {
    const keyMatch = text.match(/(?:enter|return|escape|esc|tab|space|delete|backspace|arrow|down|up|left|right|home|end|page up|page down)/i);
    const keys: Record<string, string> = {
      'enter': 'Enter', 'return': 'Enter', 'escape': 'Escape', 'esc': 'Escape',
      'tab': 'Tab', 'space': 'Space', 'delete': 'Delete', 'backspace': 'Backspace',
      'arrow down': 'ArrowDown', 'arrow up': 'ArrowUp', 'arrow left': 'ArrowLeft', 'arrow right': 'ArrowRight',
      'down': 'ArrowDown', 'up': 'ArrowUp', 'left': 'ArrowLeft', 'right': 'ArrowRight'
    };
    if (keyMatch) {
      const key = keys[keyMatch[0]] || 'Enter';
      console.log(`✓ Press key detected: ${key}`);
      return { action: 'press', value: key, confidence: 0.9, reasoning: 'Key press pattern' };
    }
  }

  // 2b. Enter/Type text (but not followed by field specifier)
  if (text.match(/^(?:type|enter|write|input)\s+(?!in\s+|into\s+)["']([^"']+)["']/i)) {
    const match = plainEnglish.match(/^(?:type|enter|write|input)\s+(?!in\s+|into\s+)["']?([^"']+?)["']?(?:\s|$)/i);
    if (match && match[1]) {
      console.log(`✓ Type text detected: ${match[1]}`);
      return { action: 'type', value: match[1], confidence: 0.9, reasoning: 'Type text pattern' };
    }
  }

  // 3. Click patterns - ENHANCED
  if (text.match(/(?:click|tap|select|push|hit|touch|press).*(?:button|link|element|field|checkbox|radio|submit|cancel|ok|yes|no)/i)) {
    const match = plainEnglish.match(/(?:click|tap|select|push|hit|touch|press)\s+(?:on\s+)?(?:the\s+)?["']?([^"']+?)["']?(?:button|link|element| button| link|$)/i);
    if (match && match[1]) {
      console.log(`✓ Click pattern detected: ${match[1]}`);
      return { action: 'click', target: match[1].toLowerCase(), confidence: 0.95, reasoning: 'Click button/link detected' };
    }
  }

  // 3b. Generic click - just "click X"
  if (text.match(/^(?:click|tap|press|select|hit|touch)\s+(?:on\s+)?(?:the\s+)?/i)) {
    const match = plainEnglish.match(/(?:click|tap|press|select|hit|touch)\s+(?:on\s+)?(?:the\s+)?["']?([^"']+?)["']?(?:\s|$)/i);
    if (match && match[1]) {
      console.log(`✓ Click detected: ${match[1]}`);
      return { action: 'click', target: match[1].toLowerCase(), confidence: 0.85, reasoning: 'Click pattern' };
    }
  }

  // 4. Search patterns - ENHANCED
  if (text.match(/search|find.*item/i)) {
    const match = plainEnglish.match(/(?:search|find|look for)\s+(?:for\s+)?["']?([^"']+?)["']?(?:\s+(?:in|on)|$| in | on )/i);
    if (match && match[1]) {
      console.log(`✓ Search detected: ${match[1]}`);
      return { action: 'search', target: 'search', value: match[1], confidence: 0.9, reasoning: 'Search action' };
    }
  }

  // 5. Fill field patterns - ENHANCED
  if (text.match(/(?:fill|enter|type).*(?:field|input|box|with|in|into)/i)) {
    // Pattern: "fill X in Y" or "enter X in Y"
    const match = plainEnglish.match(/(?:fill|enter|type)\s+["']?([^"']+?)["']?\s+(?:in|into|on)\s+(?:the\s+)?["']?([^"']+?)["']?/i);
    if (match && match[1] && match[2]) {
      console.log(`✓ Fill field detected: ${match[2]} = ${match[1]}`);
      return { action: 'fill', target: match[2].toLowerCase(), value: match[1], confidence: 0.95, reasoning: 'Fill field pattern' };
    }
  }

  // 5b. Fill with pattern: "fill X with Y"
  if (text.match(/fill.*with|set.*with/i)) {
    const match = plainEnglish.match(/(?:fill|set)\s+(?:the\s+)?["']?([^"']+?)["']?\s+with\s+["']?([^"']+?)["']?/i);
    if (match && match[1] && match[2]) {
      console.log(`✓ Fill with detected: ${match[1]} = ${match[2]}`);
      return { action: 'fill', target: match[1].toLowerCase(), value: match[2], confidence: 0.9, reasoning: 'Fill with pattern' };
    }
  }

  // 6. Wait patterns - ENHANCED
  if (text.match(/wait|hold|pause|delay/i)) {
    const match = plainEnglish.match(/(?:wait|hold|pause|delay)(?:\s+(?:for|until|till))?\s+(?:for\s+)?(?:the\s+)?["']?([^"']+?)["']?(?:\s+to\s+(?:appear|show|load|finish))?/i);
    if (match && match[1]) {
      console.log(`✓ Wait detected: ${match[1]}`);
      return { action: 'wait', target: match[1], confidence: 0.9, reasoning: 'Wait pattern' };
    }
  }

  // 7. Assert/Verify patterns - ENHANCED
  if (text.match(/assert|verify|check|confirm|should|expect|see|found|visible|present/i)) {
    const match = plainEnglish.match(/(?:assert|verify|check|confirm|should|expect|see|found|visible|present|look for)\s+(?:that\s+)?["']?([^"']+?)["']?(?:\s+is\s+visible)?(?:\s+on\s+page)?/i);
    if (match && match[1]) {
      console.log(`✓ Assert/verify detected: ${match[1]}`);
      return { action: 'assert', target: match[1], confidence: 0.9, reasoning: 'Assert/verify pattern' };
    }
  }

  // 8. Hover pattern
  if (text.match(/hover|mouseover|mouse over/i)) {
    const match = plainEnglish.match(/(?:hover|mouseover|mouse over)\s+(?:over\s+)?(?:the\s+)?["']?([^"']+?)["']?/i);
    if (match && match[1]) {
      console.log(`✓ Hover detected: ${match[1]}`);
      return { action: 'hover', target: match[1], confidence: 0.9, reasoning: 'Hover pattern' };
    }
  }

  // 9. Scroll pattern
  if (text.match(/scroll|page|view/i)) {
    if (text.match(/scroll.*top|back to top/i)) {
      console.log(`✓ Scroll to top detected`);
      return { action: 'scroll', target: 'top', confidence: 0.9, reasoning: 'Scroll to top' };
    }
    if (text.match(/scroll.*bottom|end of page/i)) {
      console.log(`✓ Scroll to bottom detected`);
      return { action: 'scroll', target: 'bottom', confidence: 0.9, reasoning: 'Scroll to bottom' };
    }
    const match = plainEnglish.match(/scroll\s+(?:to\s+)?["']?([^"']+?)["']?/i);
    if (match && match[1]) {
      console.log(`✓ Scroll detected: ${match[1]}`);
      return { action: 'scroll', target: match[1], confidence: 0.85, reasoning: 'Scroll pattern' };
    }
  }

  console.log('⚠️  No pattern matched, returning unknown');
  return { action: 'unknown', confidence: 0.1, reasoning: 'No pattern matched in fallback parser' };
}

export function convertActionIntentToParsedStep(
  intent: ActionIntent,
  originalText: string
): ParsedStep {
  return {
    keyword: 'Action',
    text: originalText,
    action: intent.action,
    target: intent.target,
    value: intent.value,
  };
}

/**
 * Generate executable Playwright code based on DOM snapshot + user step
 * This is the core of the DOM-aware execution approach
 */
export async function generatePlaywrightCode(
  userStep: string,
  domSnapshot: DOMSnapshot
): Promise<{ code: string; explanation: string }> {
  if (!process.env.GROQ_API_KEY) {
    console.warn('⚠️  Groq API key not set, cannot generate Playwright code');
    return {
      code: '',
      explanation: 'API key not set'
    };
  }

  try {
    console.log(`🤖 Generating Playwright code for: "${userStep}"`);

    // Build DOM context for the LLM
    const domContext = `
AVAILABLE BUTTONS:
${domSnapshot.buttons.map((b) => `- "${b.text}" → ${b.selector}`).join('\n')}

AVAILABLE LINKS:
${domSnapshot.links.map((l) => `- "${l.text}" → ${l.selector}`).join('\n')}

AVAILABLE INPUT FIELDS:
${domSnapshot.inputs.map((i) => `- ${i.placeholder || 'Input'} (${i.type || 'text'}) → ${i.selector}`).join('\n')}

PAGE TEXT PREVIEW:
${domSnapshot.pageText.substring(0, 500)}
`;

    const systemPrompt = `You are GitHub Copilot's Playwright automation code generator.
Generate exact, minimal Playwright code to execute user instructions.

RULES:
- Return ONLY executable JavaScript code, no explanations
- Use async function syntax like: async (page) => { await page.click(...); }
- Must be valid TypeScript/JavaScript
- Use exact selectors provided
- Add awaits for all async operations

AVAILABLE PAGE METHODS:
- page.click(selector)
- page.fill(selector, text)
- page.type(selector, text)
- page.press(key) // 'Enter', 'Escape', 'Tab'
- page.waitForSelector(selector, timeout)
- page.getByText(text).click()
- page.getByRole('button', {name: text})
- await page.locator(selector).evaluate(el => el.textContent)`;

    const userPrompt = `USER INSTRUCTION: "${userStep}"

${domContext}

Generate minimal async function that executes this instruction:`;

    const message = await getGroqClient().chat.completions.create({
      model: 'openai/gpt-oss-120b',
      max_tokens: 300,
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    });

    const responseText = message.choices[0].message.content || '';
    console.log(`📝 LLM Generated Code:\n${responseText.substring(0, 200)}`);

    return {
      code: responseText,
      explanation: 'Generated from DOM snapshot'
    };
  } catch (error) {
    console.error(`❌ Code generation error: ${error instanceof Error ? error.message : String(error)}`);
    return {
      code: '',
      explanation: `Error: ${error instanceof Error ? error.message : String(error)}`
    };
  }
}
