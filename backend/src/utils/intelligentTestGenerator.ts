import Groq from 'groq-sdk';
import * as fs from 'fs';
import * as path from 'path';
import { FrameworkStructure } from './llmFrameworkAnalyzer';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY
});

export interface WorkingCode {
  step: string;
  code: string;
}

export interface GeneratedFiles {
  featureFile: {
    path: string;
    content: string;
    fileName: string;
  };
  pageClass: {
    path: string;
    content: string;
    fileName: string;
  };
  testFile: {
    path: string;
    content: string;
    fileName: string;
  };
}

/**
 * Intelligent test generation using framework documentation
 * Maps working code to actual base class methods from framework
 */
export async function generateFromWorkingCodeWithFrameworkDocs(
  workingCodeSteps: WorkingCode[],
  framework: FrameworkStructure,
  frameworkDoc: any,
  scenarioName: string,
  repoPath: string
): Promise<GeneratedFiles> {
  console.log(`🧠 Intelligent generation with framework documentation...`);
  console.log(`📚 Using base class: ${frameworkDoc.baseClass?.name || framework.baseClassName}`);
  
  // Extract selectors and actions from working code
  const extractedSteps = extractSelectorsFromWorkingCode(workingCodeSteps);
  
  // Generate smart code using framework docs to map methods
  const llmOutput = await generateWithFrameworkDocMapping(
    extractedSteps,
    framework,
    frameworkDoc,
    scenarioName
  );

  // Create page class with proper method inheritance
  const pageClassCode = generatePageClassUsingFramework(
    llmOutput.pageClassName,
    llmOutput.pageClassMethods,
    llmOutput.baseClassMethods,
    framework,
    frameworkDoc
  );

  // Create feature file
  const featureCode = generateFeatureFile(scenarioName, llmOutput.featureSteps);

  // Create test file using the page class
  const testCode = generateTestFileUsingFramework(
    scenarioName,
    llmOutput.pageClassName,
    llmOutput.pageClassMethods,
    framework
  );

  const pageFileName = `${llmOutput.pageClassName}.ts`;
  const featureFileName = `${sanitizeName(scenarioName)}.feature`;
  const testFileName = `${sanitizeName(scenarioName)}.spec.ts`;

  const pagesDir = path.join(repoPath, framework.pageObjectLocation);
  const featuresDir = path.join(repoPath, framework.featureFileLocation);

  if (!fs.existsSync(pagesDir)) {
    fs.mkdirSync(pagesDir, { recursive: true });
  }
  if (!fs.existsSync(featuresDir)) {
    fs.mkdirSync(featuresDir, { recursive: true });
  }

  return {
    featureFile: {
      path: path.join(featuresDir, featureFileName),
      content: featureCode,
      fileName: featureFileName
    },
    pageClass: {
      path: path.join(pagesDir, pageFileName),
      content: pageClassCode,
      fileName: pageFileName
    },
    testFile: {
      path: path.join(featuresDir, testFileName),
      content: testCode,
      fileName: testFileName
    }
  };
}

/**
 * Intelligent test generation using actual working code
 * Reads working code + framework to generate smart feature files and page classes
 * (Legacy - now delegates to generateFromWorkingCodeWithFrameworkDocs)
 */
export async function generateFromWorkingCode(
  workingCodeSteps: WorkingCode[],
  framework: FrameworkStructure,
  scenarioName: string,
  repoPath: string
): Promise<GeneratedFiles> {
  console.log(`🧠 Intelligent test generation from working code...`);
  console.log(`📝 Analyzing ${workingCodeSteps.length} working code blocks...`);

  // Create a minimal framework doc for backward compatibility
  const minimalFrameworkDoc = {
    baseClass: {
      name: framework.baseClassName || 'BasePage',
      path: framework.baseClassPath || './BasePage',
      methods: []
    },
    pageObjects: [],
    conventions: [],
    recommendations: []
  };

  return generateFromWorkingCodeWithFrameworkDocs(
    workingCodeSteps,
    framework,
    minimalFrameworkDoc,
    scenarioName,
    repoPath
  );
}

interface ExtractedStep {
  description: string;
  code: string;
  action: string;
  selector?: string;
  value?: string;
}

function extractSelectorsFromWorkingCode(steps: WorkingCode[]): ExtractedStep[] {
  return steps.map(step => {
    const code = step.code;
    let action = 'unknown';
    let selector = '';
    let value = '';

    // Extract action type
    if (code.includes('goto')) action = 'navigate';
    else if (code.includes('click')) action = 'click';
    else if (code.includes('fill')) action = 'fill';
    else if (code.includes('selectOption')) action = 'select';
    else if (code.includes('waitForSelector')) action = 'wait';
    else if (code.includes('expect')) action = 'assert';

    // Extract selector
    const selectorMatch = code.match(/['"`]([^'"`]+)['"`]/);
    if (selectorMatch) {
      selector = selectorMatch[1];
    }

    return {
      description: step.step,
      code,
      action,
      selector,
      value
    };
  });
}

/**
 * Map working code to framework base class methods
 */
async function generateWithFrameworkDocMapping(
  extractedSteps: ExtractedStep[],
  framework: FrameworkStructure,
  frameworkDoc: any,
  scenarioName: string
): Promise<any> {
  const baseClassName = frameworkDoc.baseClass?.name || framework.baseClassName || 'BasePage';
  const pageClassName = `${sanitizeName(scenarioName)}Page`;
  
  // Get base class methods from framework doc
  const baseClassMethods = frameworkDoc.baseClass?.methods || [];
  const baseClassMethodsStr = baseClassMethods
    .map((m: any) => `${m.name}(${m.signature || ''}): ${m.description || m.name}`)
    .join('\n  - ');

  const stepsDescription = extractedSteps
    .map((s, i) => `${i + 1}. ${s.description} → Action: ${s.action}, Selector: "${s.selector}"`)
    .join('\n');

  const prompt = `You are a Playwright POM expert. Map working code to base class methods intelligently.

FRAMEWORK BASE CLASS AVAILABLE METHODS:
${baseClassMethodsStr || 'No methods documented'}

WORKING CODE STEPS:
${stepsDescription}

SCENARIO: ${scenarioName}

Your task:
1. Look at each working code action (click, fill, navigate, etc.)
2. Check if the selector/action matches any base class method semantically
3. Map to base class method if match found (e.g., "click on 'text=login'" → "clickLoginButton()")
4. Create new methods ONLY if no base class method matches
5. Generate feature steps that match the actions

Output ONLY valid JSON:
{
  "pageClassName": "${pageClassName}",
  "pageClassMethods": [
    {
      "name": "methodName",
      "isFromBase": false,
      "selector": "selector if new method",
      "action": "action type",
      "description": "description"
    }
  ],
  "baseClassMethods": [
    {
      "name": "methodFromBase",
      "isFromBase": true,
      "description": "Mapped from base class"
    }
  ],
  "featureSteps": ["Given/When/Then steps"]
}`;

  try {
    const response = await groq.chat.completions.create({
      model: 'openai/gpt-oss-120b',
      max_tokens: 2500,
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ]
    });

    const responseText = response.choices[0].message.content || '{}';
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    
    if (!jsonMatch) {
      console.warn('⚠️  LLM response invalid, using fallback');
      return generateFallbackFrameworkOutput(extractedSteps, pageClassName, scenarioName);
    }

    const parsed = JSON.parse(jsonMatch[0]);
    return {
      pageClassName: parsed.pageClassName || pageClassName,
      pageClassMethods: parsed.pageClassMethods || [],
      baseClassMethods: parsed.baseClassMethods || [],
      featureSteps: parsed.featureSteps || extractedSteps.map(s => `When ${s.description}`)
    };
  } catch (error) {
    console.error('❌ Framework mapping failed:', error);
    return generateFallbackFrameworkOutput(extractedSteps, pageClassName, scenarioName);
  }
}

function generateFallbackFrameworkOutput(
  steps: ExtractedStep[],
  pageClassName: string,
  scenarioName: string
) {
  return {
    pageClassName,
    pageClassMethods: steps.map((s, i) => ({
      name: `step${i + 1}`,
      isFromBase: false,
      selector: s.selector,
      action: s.action,
      description: s.description
    })),
    baseClassMethods: [],
    featureSteps: steps.map(s => `When ${s.description}`)
  };
}

/**
 * Generate page class using framework documentation
 */
/**
 * Validate if a string is a valid Playwright selector (not a wait condition)
 */
function isValidPlaywrightSelector(selector: string): boolean {
  if (!selector || typeof selector !== 'string' || selector.length === 0) {
    return false;
  }

  // List of invalid patterns that are NOT CSS selectors but wait conditions or options
  const invalidPatterns = [
    'networkidle',
    'domcontentloaded', 
    'load',
    'commit',
    'waituntil',
    'timeout',
    'waitfor',
    'undefined',
    'null',
    'true',
    'false'
  ];

  const lowerSelector = selector.toLowerCase().trim();
  
  // Check if selector contains any invalid patterns
  for (const pattern of invalidPatterns) {
    if (lowerSelector === pattern || lowerSelector.includes(`'${pattern}'`) || lowerSelector.includes(`"${pattern}"`)) {
      return false;
    }
  }

  // Must have at least one valid CSS selector character
  const hasValidChars = /[#.\w\-|>+~:>]/.test(selector);
  return hasValidChars && selector.length > 0 && selector.length < 500;
}

/**
 * Sanitize selector to ensure it's safe to use
 */
function sanitizeSelector(selector: string): string {
  if (!selector || !isValidPlaywrightSelector(selector)) {
    return 'body'; // Safe fallback
  }
  
  return selector.trim();
}

function generatePageClassUsingFramework(
  pageClassName: string,
  customMethods: any[],
  baseClassMethods: any[],
  framework: FrameworkStructure,
  frameworkDoc: any
): string {
  const baseClass = frameworkDoc.baseClass?.name || framework.baseClassName || 'BasePage';
  const basePath = framework.pageObjectLocation || 'pages';
  const classNameVariable = pageClassName.charAt(0).toLowerCase() + pageClassName.slice(1);

  let code = `import type { Locator, Page } from '@playwright/test';\n`;
  code += `import { ${baseClass} } from './${baseClass}';\n`;
  code += `import { Logger } from '../utils/logger/Logger';\n\n`;
  
  code += `/**\n`;
  code += ` * ${pageClassName} - Page Object Model for scenario-specific actions\n`;
  code += ` * \n`;
  code += ` * Extends ${baseClass} to inherit all common Playwright interactions:\n`;
  code += ` * - navigate(path) - Navigate to URL with logging\n`;
  code += ` * - clickElement(locator, stepName) - Click with smart wait\n`;
  code += ` * - fillElement(locator, value, stepName) - Fill input with logging\n`;
  code += ` * - getText(locator) - Get element text\n`;
  code += ` * - isVisible(locator) - Check if visible (no throw)\n`;
  code += ` * - waitForVisible(locator, timeout) - Wait for element\n`;
  code += ` * - waitForURLContains(value) - Wait for URL match\n`;
  code += ` * - selectOption(locator, value) - Select dropdown option\n`;
  code += ` * - safePress(locator, key) - Press key on element\n`;
  code += ` * \n`;
  code += ` * This class adds SCENARIO-SPECIFIC methods that wrap inherited methods\n`;
  code += ` * with domain-specific logic specific to the test case.\n`;
  code += ` */\n`;
  code += `export class ${pageClassName} extends ${baseClass} {\n`;
  
  // Add locator properties for selectors - ONLY VALID ones
  code += `  // Define selectors as properties for reusability\n`;
  const uniqueSelectors = new Set<string>();
  const validMethods: any[] = [];

  customMethods.forEach((method: any) => {
    // Only add methods with VALID selectors
    if (method.selector && isValidPlaywrightSelector(method.selector) && !uniqueSelectors.has(method.selector)) {
      uniqueSelectors.add(method.selector);
      const selectorName = generateSelectorPropertyName(method.name || method.description);
      code += `  private readonly ${selectorName} = this.page.locator('${sanitizeSelector(method.selector)}');\n`;
      validMethods.push(method);
    } else if (!method.selector) {
      // Keep methods without selectors too (they might be navigation methods)
      validMethods.push(method);
    }
  });
  code += `\n`;

  code += `  constructor(page: Page, logger: Logger) {\n`;
  code += `    super(page, logger);\n`;
  code += `  }\n\n`;

  // Organize methods by category - ONLY VALID METHODS
  code += generateMethodsByCategory(validMethods, pageClassName);

  code += `}\n`;
  return code;
}

/**
 * Generate property name from method name
 */
function generateSelectorPropertyName(methodName: string): string {
  // Convert camelCase to snakeCase for property
  return methodName.replace(/([A-Z])/g, '_$1').toLowerCase().replace(/^_/, '') + 'Selector';
}

/**
 * Organize methods into categories
 */
function generateMethodsByCategory(methods: any[], pageClassName: string): string {
  let code = '';
  
  const categories: { [key: string]: any[] } = {
    'Navigation & Page State': [],
    'Actions': [],
    'Verification & Assertions': []
  };

  // Categorize methods
  methods.forEach((method: any) => {
    const desc = (method.description || method.name).toLowerCase();
    if (desc.includes('navigate') || desc.includes('load') || desc.includes('home') || desc.includes('page title')) {
      categories['Navigation & Page State'].push(method);
    } else if (desc.includes('verify') || desc.includes('check') || desc.includes('assert') || desc.includes('visible')) {
      categories['Verification & Assertions'].push(method);
    } else {
      categories['Actions'].push(method);
    }
  });

  // Generate code for each category
  for (const [categoryName, categoryMethods] of Object.entries(categories)) {
    if (categoryMethods.length === 0) continue;

    code += `  // ============================================================\n`;
    code += `  // ${categoryName.toUpperCase()}\n`;
    code += `  // ============================================================\n\n`;

    categoryMethods.forEach((method: any) => {
      const methodName = toCamelCase(method.name || method.description);
      const returnType = method.name?.includes('verify') || method.name?.includes('get') || method.name?.includes('is') ? 'boolean | string' : pageClassName;
      const returnStatement = returnType === pageClassName ? `return this;` : `return result;`;
      const hasValidSelector = method.selector && isValidPlaywrightSelector(method.selector);

      code += `  /**\n`;
      code += `   * ${method.description || method.name}\n`;
      code += `   * Uses inherited ${baseClassMethodForAction(method.action)} method\n`;
      code += `   */\n`;
      code += `  async ${methodName}(): Promise<${returnType}> {\n`;
      
      // Generate method body based on action type WITH SELECTOR VALIDATION
      if (method.action?.toLowerCase().includes('click')) {
        if (hasValidSelector) {
          code += `    const locator = this.page.locator('${sanitizeSelector(method.selector)}');\n`;
          code += `    await this.clickElement(locator, '${methodName}');\n`;
        } else {
          code += `    // TODO: Implement click - update with valid selector\n`;
          code += `    // const locator = this.page.locator('selector');\n`;
          code += `    // await this.clickElement(locator, '${methodName}');\n`;
        }
        code += `    ${returnStatement}\n`;
      } else if (method.action?.toLowerCase().includes('fill')) {
        if (hasValidSelector) {
          code += `    const value = ''; // TODO: Set the value to fill\n`;
          code += `    const locator = this.page.locator('${sanitizeSelector(method.selector)}');\n`;
          code += `    await this.fillElement(locator, value, '${methodName}');\n`;
        } else {
          code += `    // TODO: Implement fill - update with valid selector and value\n`;
          code += `    // const locator = this.page.locator('selector');\n`;
          code += `    // await this.fillElement(locator, 'value', '${methodName}');\n`;
        }
        code += `    ${returnStatement}\n`;
      } else if (method.action?.toLowerCase().includes('navigate')) {
        const navUrl = hasValidSelector ? sanitizeSelector(method.selector) : '/';
        code += `    await this.navigate('${navUrl}');\n`;
        code += `    // Wait for page content to load\n`;
        code += `    await this.waitForVisible(this.page.locator('body'), 10000);\n`;
        code += `    ${returnStatement}\n`;
      } else if (method.action?.toLowerCase().includes('verify') || method.action?.toLowerCase().includes('check')) {
        if (hasValidSelector) {
          code += `    const locator = this.page.locator('${sanitizeSelector(method.selector)}');\n`;
          code += `    const result = await this.isVisible(locator);\n`;
        } else {
          code += `    // TODO: Implement verification - update with valid selector\n`;
          code += `    // const locator = this.page.locator('selector');\n`;
          code += `    // const result = await this.isVisible(locator);\n`;
          code += `    const result = false;\n`;
        }
        code += `    ${returnStatement}\n`;
      } else if (method.action?.toLowerCase().includes('get')) {
        if (hasValidSelector) {
          code += `    const locator = this.page.locator('${sanitizeSelector(method.selector)}');\n`;
          code += `    const result = await this.getText(locator);\n`;
        } else {
          code += `    // TODO: Implement getText - update with valid selector\n`;
          code += `    // const locator = this.page.locator('selector');\n`;
          code += `    // const result = await this.getText(locator);\n`;
          code += `    const result = '';\n`;
        }
        code += `    ${returnStatement}\n`;
      } else {
        code += `    // TODO: Implement ${methodName}\n`;
        code += `    ${returnStatement}\n`;
      }
      
      code += `  }\n\n`;
    });
  }

  return code;
}

/**
 * Get base class method for action
 */
function baseClassMethodForAction(action: string): string {
  const actionLower = action?.toLowerCase() || '';
  if (actionLower.includes('click')) return 'clickElement()';
  if (actionLower.includes('fill')) return 'fillElement()';
  if (actionLower.includes('navigate')) return 'navigate()';
  if (actionLower.includes('verify') || actionLower.includes('check')) return 'isVisible()';
  if (actionLower.includes('get')) return 'getText()';
  if (actionLower.includes('wait')) return 'waitForVisible()';
  if (actionLower.includes('select')) return 'selectOption()';
  return 'inherited method';
}

/**
 * Convert string to camelCase
 */
function toCamelCase(str: string): string {
  return str
    .replace(/(?:^\w|[A-Z]|\b\w)/g, (word, index) => index === 0 ? word.toLowerCase() : word.toUpperCase())
    .replace(/\s+/g, '');
}

/**
 * Generate test file using proper POM
 */
function generateTestFileUsingFramework(
  scenarioName: string,
  pageClassName: string,
  methods: any[],
  framework: FrameworkStructure
): string {
  let code = `import { test, expect } from '@playwright/test';\n`;
  code += `import { ${pageClassName} } from '../${framework.pageObjectLocation}/${pageClassName}';\n\n`;

  code += `describe('${scenarioName}', () => {\n`;
  code += `  test('${scenarioName}', async ({ page }) => {\n`;
  code += `    const ${pageClassName.charAt(0).toLowerCase() + pageClassName.slice(1)} = new ${pageClassName}(page);\n\n`;

  // Call methods - both base class and custom
  const allMethods = methods || [];
  allMethods.forEach((method, index) => {
    const instanceName = pageClassName.charAt(0).toLowerCase() + pageClassName.slice(1);
    code += `    // Step ${index + 1}: ${method.description || ''}\n`;
    code += `    await ${instanceName}.${method.name}();\n`;
  });

  code += `  });\n`;
  code += `});\n`;

  return code;
}

function generateFeatureFile(scenarioName: string, steps: string[]): string {
  let feature = `Feature: ${scenarioName}\n\n`;
  feature += `  Scenario: ${scenarioName}\n`;
  
  steps.forEach(step => {
    feature += `    ${step}\n`;
  });

  return feature;
}


function sanitizeName(name: string): string {
  return name
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '_')
    .toLowerCase();
}
