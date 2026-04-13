import Groq from 'groq-sdk';
import { Page } from 'playwright';
import PlaywrightTools from './playwrightTools';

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

export interface AgentStep {
  action: string;
  description: string;
  target?: string;
  value?: string;
}

export interface AgentPlan {
  goal: string;
  steps: AgentStep[];
  reasoning: string;
}

export interface ExecutionContext {
  currentURL: string;
  pageTitle: string;
  pageStructure: any;
  buttons: string[];
  links: string[];
  inputs: string[];
  lastError?: string;
  previousSteps: string[];
}

/**
 * Advanced Playwright MCP-like Agent
 * - Plans complex test scenarios
 * - Executes with continuous LLM guidance
 * - Handles errors intelligently
 * - Uses 80+ Playwright tools
 */
export class PlaywrightAgent {
  private tools: PlaywrightTools;
  private conversationHistory: Array<{ role: string; content: string }> = [];
  private maxRetries = 3;

  constructor(private page: Page) {
    this.tools = new PlaywrightTools(page);
  }

  /**
   * Generate a plan for a high-level goal
   */
  async planSteps(goal: string): Promise<AgentPlan> {
    console.log(`\n📋 Planning steps for goal: "${goal}"`);

    const context = await this.getExecutionContext();
    const pageStructure = JSON.stringify(context, null, 2);

    const systemPrompt = `You are an intelligent Playwright automation agent planner, like GitHub Copilot's Playwright MCP.
Given a goal and current page state, generate detailed steps to accomplish it.

Available Playwright tools: click, fill, press, navigate, wait, screenshot, getPageText, hasText, getURL, and 80+ more.

RESPOND WITH VALID JSON ONLY:
{
  "goal": "...",
  "steps": [
    {"action": "click|fill|press|navigate|wait|...", "description": "...", "target": "...", "value": "..."},
    ...
  ],
  "reasoning": "Why these steps accomplish the goal"
}`;

    const userPrompt = `Goal: "${goal}"

Current Page State:
- URL: ${context.currentURL}
- Title: ${context.pageTitle}
- Buttons: ${context.buttons.join(', ') || 'None found'}
- Links: ${context.links.join(', ') || 'None found'}
- Input fields: ${context.inputs.join(', ') || 'None found'}
- Page text sample: ${(await this.tools.getPageText()).substring(0, 300)}

Generate step-by-step plan:`;

    this.conversationHistory.push({
      role: 'user',
      content: userPrompt
    });

    try {
      const response = await getGroqClient().chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        max_tokens: 800,
        temperature: 0.3,
        messages: [
          { role: 'system', content: systemPrompt },
          ...this.conversationHistory
        ] as any,
      });

      const responseText = response.choices[0].message.content || '';
      this.conversationHistory.push({
        role: 'assistant',
        content: responseText
      });

      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('Could not parse plan JSON');
      }

      const plan = JSON.parse(jsonMatch[0]);
      console.log(`✅ Plan generated with ${plan.steps?.length || 0} steps`);
      return plan;
    } catch (error) {
      console.error('❌ Plan generation failed:', error);
      throw error;
    }
  }

  /**
   * Execute a plan with error handling - FAST execution for fallback
   * Retries immediately without delays, no LLM recovery (already a fallback)
   */
  async executePlan(plan: AgentPlan): Promise<{ success: boolean; result: string; attempts: number }> {
    console.log(`\n🚀 Executing plan: "${plan.goal}"`);
    let totalAttempts = 0;

    for (let stepIndex = 0; stepIndex < plan.steps.length; stepIndex++) {
      const step = plan.steps[stepIndex];
      let retries = 0;

      while (retries < this.maxRetries) {
        totalAttempts++;
        console.log(`\n📍 Step ${stepIndex + 1}/${plan.steps.length} (Attempt ${retries + 1}/${this.maxRetries})`);
        console.log(`   Action: ${step.action} - ${step.description}`);

        try {
          const result = await this.executeAction(step);
          console.log(`   ✅ Success: ${result}`);
          break;
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          console.log(`   ❌ Failed: ${errorMsg}`);

          retries++;
          if (retries >= this.maxRetries) {
            // Fail fast - no LLM recovery (already a fallback mechanism)
            throw new Error(`Max retries exceeded (${this.maxRetries}): ${errorMsg}`);
          }
          // FAST: Retry immediately without delay
        }
      }
    }

    console.log(`\n✅ Plan completed in ${totalAttempts} total attempts`);
    return {
      success: true,
      result: `Executed ${plan.steps.length} steps successfully`,
      attempts: totalAttempts
    };
  }

  /**
   * Execute a single action using the appropriate tool
   */
  private async executeAction(step: AgentStep): Promise<string> {
    const action = step.action.toLowerCase();
    const target = step.target || '';
    const value = step.value || '';

    switch (action) {
      case 'navigate':
      case 'goto':
        await this.tools.goto(value || target);
        return `Navigated to ${value || target}`;

      case 'click':
        await this.tools.click(target);
        return `Clicked on ${target}`;

      case 'fill':
      case 'type':
        await this.tools.fill(target, value);
        return `Filled ${target} with "${value}"`;

      case 'press':
        await this.tools.press(value || target);
        return `Pressed ${value || target}`;

      case 'wait':
        if (target.startsWith('/')) {
          // Regex pattern for text matching
          await this.tools.waitForText(target.slice(1, -1), 3000);
        } else {
          await this.tools.waitForSelector(target, 3000);
        }
        return `Waited for ${target}`;

      case 'screenshot':
        await this.tools.screenshot();
        return 'Screenshot taken';

      case 'scroll':
        if (target === 'top') await this.tools.scrollToTop();
        else if (target === 'bottom') await this.tools.scrollToBottom();
        else await this.tools.scrollToElement(target);
        return `Scrolled to ${target}`;

      case 'hover':
        await this.tools.hover(target);
        return `Hovered over ${target}`;

      case 'check':
        await this.tools.check(target);
        return `Checked ${target}`;

      case 'uncheck':
        await this.tools.uncheck(target);
        return `Unchecked ${target}`;

      case 'select':
        await this.tools.selectByValue(target, value);
        return `Selected ${value} in ${target}`;

      case 'clear':
        await this.tools.clear(target);
        return `Cleared ${target}`;

      case 'assert':
      case 'verify':
        const hasText = await this.tools.hasText(target);
        if (!hasText) throw new Error(`Text "${target}" not found on page`);
        return `Verified text "${target}" is visible`;

      case 'delay':
      case 'wait_time':
        const ms = parseInt(value) || 1000;
        await this.tools.delay(ms);
        return `Waited ${ms}ms`;

      case 'submit':
        await this.tools.submitForm(target);
        return `Submitted form`;

      case 'get_text':
        const text = await this.tools.getText(target);
        return `Got text: ${text}`;

      case 'get_page_text':
        const pageText = await this.tools.getPageText();
        return `Page text retrieved (${pageText.length} chars)`;

      default:
        throw new Error(`Unknown action: ${action}`);
    }
  }

  /**
   * Ask LLM for recovery strategy when a step fails
   */
  private async askForRecovery(
    failedStep: AgentStep,
    error: string,
    completedSteps: AgentStep[]
  ): Promise<AgentStep | null> {
    console.log(`🤔 Asking LLM for recovery strategy...`);

    const context = await this.getExecutionContext();
    context.lastError = error;
    context.previousSteps = completedSteps.map(s => s.description);

    const recoveryPrompt = `The following step failed:
Action: ${failedStep.action}
Target: ${failedStep.target}
Value: ${failedStep.value}
Error: ${error}

Current page state:
- URL: ${context.currentURL}
- Available buttons: ${context.buttons.join(', ')}
- Available links: ${context.links.join(', ')}
- Available inputs: ${context.inputs.join(', ')}

What alternative action should we take? Respond with JSON:
{"action":"...","target":"...","value":"...","description":"..."}

Or respond with {"action":"skip"} to skip this step.`;

    this.conversationHistory.push({
      role: 'user',
      content: recoveryPrompt
    });

    try {
      const response = await getGroqClient().chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        max_tokens: 300,
        temperature: 0.5,
        messages: [
          ...this.conversationHistory
        ] as any,
      });

      const responseText = response.choices[0].message.content || '';
      this.conversationHistory.push({
        role: 'assistant',
        content: responseText
      });

      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return null;

      const recovery = JSON.parse(jsonMatch[0]);
      if (recovery.action === 'skip') return null;
      return recovery as AgentStep;
    } catch (error) {
      console.error('Recovery prompt failed:', error);
      return null;
    }
  }

  /**
   * Get rich context about the current page state
   */
  private async getExecutionContext(): Promise<ExecutionContext> {
    try {
      const allText = await this.tools.getPageText();
      const links = await this.tools.getAllLinks();
      const buttons = await this.tools.getAllButtons();
      const inputs = await this.tools.getAllInputs();

      return {
        currentURL: await this.tools.getURL(),
        pageTitle: await this.tools.getTitle(),
        pageStructure: await this.tools.getPageStructure(),
        buttons: buttons || [],
        links: links.map((l: any) => l.text || l.href).slice(0, 10) || [],
        inputs: inputs.map((i: any) => i.placeholder || i.name || i.type).slice(0, 10) || [],
        previousSteps: []
      };
    } catch (error) {
      console.error('Failed to get execution context:', error);
      return {
        currentURL: 'unknown',
        pageTitle: 'unknown',
        pageStructure: {},
        buttons: [],
        links: [],
        inputs: [],
        previousSteps: []
      };
    }
  }

  /**
   * Ask a question about the current page to the LLM agent
   */
  async ask(question: string): Promise<string> {
    console.log(`\n❓ Asking LLM: "${question}"`);

    const context = await this.getExecutionContext();

    const prompt = `Current page context:
- URL: ${context.currentURL}
- Title: ${context.pageTitle}
- Buttons: ${context.buttons.join(', ')}
- Page has ${context.pageStructure.buttons} buttons, ${context.pageStructure.links} links, ${context.pageStructure.inputs} inputs

User question: "${question}"

Provide a helpful response based on the page state. Be concise.`;

    this.conversationHistory.push({
      role: 'user',
      content: prompt
    });

    try {
      const response = await getGroqClient().chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        max_tokens: 300,
        messages: [
          ...this.conversationHistory
        ] as any,
      });

      const answer = response.choices[0].message.content || '';
      this.conversationHistory.push({
        role: 'assistant',
        content: answer
      });

      return answer;
    } catch (error) {
      return `Error getting answer: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  /**
   * Clear conversation history (for new test scenario)
   */
  resetConversation() {
    this.conversationHistory = [];
    console.log('🔄 Conversation history cleared');
  }
}

export default PlaywrightAgent;
