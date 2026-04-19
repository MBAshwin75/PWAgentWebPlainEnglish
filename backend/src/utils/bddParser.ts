export interface ParsedStep {
  keyword: string;
  text: string;
  action: string;
  target?: string;
  value?: string;
}

export interface ParsedScenario {
  name: string;
  steps: ParsedStep[];
}

export interface ParsedFeature {
  name: string;
  scenarios: ParsedScenario[];
}

export function parseBDD(bddText: string): ParsedFeature & { raw: string } {
  const lines = bddText.split('\n').filter(line => line.trim());
  const result: ParsedFeature = {
    name: 'Test Scenario',
    scenarios: []
  };

  let currentScenario: ParsedScenario | null = null;
  const defaultScenario: ParsedScenario = {
    name: 'Test Execution',
    steps: []
  };

  for (const line of lines) {
    const trimmed = line.trim();

    // Check for Gherkin Feature
    if (trimmed.startsWith('Feature:')) {
      result.name = trimmed.replace('Feature:', '').trim();
      continue;
    }

    // Check for Gherkin Scenario
    if (trimmed.startsWith('Scenario:')) {
      if (currentScenario && currentScenario.steps.length > 0) {
        result.scenarios.push(currentScenario);
      }
      currentScenario = {
        name: trimmed.replace('Scenario:', '').trim(),
        steps: []
      };
      continue;
    }

    // Check for Gherkin keywords (Given, When, Then, And, But)
    if (trimmed.match(/^(Given|When|Then|And|But)\s+/i)) {
      const step = parseStep(trimmed);
      if (!currentScenario) {
        currentScenario = defaultScenario;
      }
      currentScenario.steps.push(step);
      continue;
    }

    // Accept any plain English line as a step
    if (trimmed.length > 0 && !trimmed.startsWith('#')) {
      const step = parseStep(trimmed);
      if (!currentScenario) {
        currentScenario = defaultScenario;
      }
      currentScenario.steps.push(step);
    }
  }

  // Add the final scenario
  if (currentScenario && currentScenario.steps.length > 0) {
    result.scenarios.push(currentScenario);
  }

  return {
    ...result,
    raw: bddText
  };
}

function parseStep(stepText: string): ParsedStep {
  const keywordMatch = stepText.match(/^(Given|When|Then|And|But)\s+/i);
  const keyword = keywordMatch ? keywordMatch[1] : 'Action';
  const text = stepText.replace(/^(Given|When|Then|And|But)\s+/i, '').trim();

  // Try to detect action from plain text - be very flexible
  const lowerText = text.toLowerCase();
  
  // Navigate patterns
  if (lowerText.match(/(?:navigate|go|visit|open|load|load page|open page|open url|goto|go to)\s+(?:to\s+)?/i)) {
    const match = text.match(/(?:navigate|go|visit|open|load|load page|open page|open url|goto|go to)\s+(?:to\s+)?["']?([^"';\n]+?)["']?(?:;|$)/i);
    const url = match ? match[1].trim() : '';
    if (url) return { keyword, text, action: 'navigate', value: url };
  }

  // Search patterns - treat as fill action on search field
  if (lowerText.match(/search\s+(?:for\s+)?/i)) {
    const match = text.match(/search\s+(?:for\s+)?["']?([^"']+?)["']?\s+(?:in|on|at)\s+(?:the\s+)?(?:search\s+)?field/i) ||
                  text.match(/search\s+(?:for\s+)?["']?([^"']+?)["']?(\s|$)/i);
    if (match && match[1]) {
      return { keyword, text, action: 'search', target: 'search', value: match[1].trim() };
    }
  }

  // Click patterns - very flexible
  if (lowerText.match(/(?:click|tap|press|select|push|submit|hit|touch)\s+(?:on\s+)?(?:the\s+)?/i)) {
    // Try multiple patterns for click targets
    let match = text.match(/(?:click|tap|press|select|push|submit|hit|touch)\s+(?:on\s+)?(?:the\s+)?["']([^"']+?)["']/i);
    if (!match) match = text.match(/(?:click|tap|press|select|push|submit|hit|touch)\s+(?:on\s+)?(?:the\s+)?["']?([^"';\n]+?)["']?(?:;|$| button| link| element| field)/i);
    
    if (match && match[1]) {
      return { keyword, text, action: 'click', target: match[1].trim() };
    }
  }

  // Fill/Type patterns - very flexible for "enter X in Y", "fill X with Y", "type X"
  if (lowerText.match(/(?:enter|fill|type|input|set)\s+/i)) {
    // Pattern 1: "enter value in field" or "type password"
    const match1 = text.match(/(?:enter|type|input)\s+["']?([^"']+?)["']?\s+(?:in|into|on)\s+(?:the\s+)?["']?([^"']+?)["']?/i);
    if (match1 && match1[1] && match1[2]) {
      return { keyword, text, action: 'fill', target: match1[2].trim(), value: match1[1].trim() };
    }
    
    // Pattern 2: "fill X with Y"
    const match2 = text.match(/(?:fill|set)\s+(?:the\s+)?["']?([^"']+?)["']?\s+with\s+["']?([^"']+?)["']?/i);
    if (match2 && match2[1] && match2[2]) {
      return { keyword, text, action: 'fill', target: match2[1].trim(), value: match2[2].trim() };
    }
    
    // Pattern 3: "type in search" or similar
    const match3 = text.match(/(?:type|enter)\s+["']?([^"']+?)["']?/i);
    if (match3 && match3[1]) {
      return { keyword, text, action: 'type', value: match3[1].trim() };
    }
  }

  // Press/Key patterns
  if (lowerText.match(/(?:press|hit|push|key)\s+(?:the\s+)?/i)) {
    const match = text.match(/(?:press|hit|push|key)\s+(?:the\s+)?["']?(\w+)["']?/i);
    if (match && match[1]) {
      return { keyword, text, action: 'press', value: match[1].trim() };
    }
  }

  // Wait patterns
  if (lowerText.match(/(?:wait|wait for|wait until|hold|pause|delay)\s+(?:for\s+)?(?:the\s+)?/i)) {
    const match = text.match(/(?:wait|wait for|wait until|wait till|hold|pause|delay)\s+(?:for\s+)?(?:the\s+)?["']?([^"']+?)["']?(?:\s+to\s+appear|\s+to\s+show)?/i);
    if (match && match[1]) {
      return { keyword, text, action: 'wait', target: match[1].trim() };
    }
  }

  // Assert/Verify patterns - very flexible
  if (lowerText.match(/(?:assert|verify|check|confirm|should see|should have|should contain|expect|see|visible|look for|find)\s+/i)) {
    const match = text.match(/(?:assert|verify|check|confirm|should see|should have|should contain|expect|see|visible|look for|find)\s+["']?([^"']+?)["']?(?:\s+is visible)?(?:\s+on page)?/i);
    if (match && match[1]) {
      return { keyword, text, action: 'assert', target: match[1].trim() };
    }
  }

  // Hover patterns
  if (lowerText.match(/(?:hover|hover over)\s+(?:the\s+)?/i)) {
    const match = text.match(/(?:hover|hover over)\s+(?:the\s+)?["']?([^"']+?)["']?/i);
    if (match && match[1]) {
      return { keyword, text, action: 'hover', target: match[1].trim() };
    }
  }

  // Scroll patterns
  if (lowerText.match(/(?:scroll|page|view)\s+(?:to|down|up)/i)) {
    if (lowerText.match(/scroll\s+(?:to\s+)?top/i)) {
      return { keyword, text, action: 'scroll', target: 'top' };
    }
    if (lowerText.match(/scroll\s+(?:to\s+)?bottom/i)) {
      return { keyword, text, action: 'scroll', target: 'bottom' };
    }
    const match = text.match(/scroll\s+(?:to\s+)?["']?([^"']+?)["']?/i);
    if (match && match[1]) {
      return { keyword, text, action: 'scroll', target: match[1].trim() };
    }
  }

  return { keyword, text, action: 'unknown' };
}

export function validateBDD(bddText: string): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!bddText || bddText.trim().length === 0) {
    errors.push('Please enter some test instructions');
    return { valid: false, errors };
  }

  const lines = bddText.split('\n').filter(line => line.trim().length > 0);
  
  if (lines.length === 0) {
    errors.push('Please enter test instructions');
    return { valid: false, errors };
  }

  // That's it - very flexible validation
  return {
    valid: true,
    errors: []
  };
}
