import * as fs from 'fs';
import * as path from 'path';
import Groq from 'groq-sdk';
import { FrameworkStructure } from './llmFrameworkAnalyzer';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY
});

export interface GeneratedTestFile {
  path: string;
  content: string;
  type: 'feature' | 'test';
  fileName: string;
}

/**
 * Generate both feature files and TypeScript test files using LLM
 */
export async function generateSmartTestFiles(
  gherkinSteps: string[],
  framework: FrameworkStructure,
  repoPath: string
): Promise<GeneratedTestFile[]> {
  const files: GeneratedTestFile[] = [];

  console.log(`📝 Generating smart test files with LLM support...`);

  const scenarioName = extractScenarioName(gherkinSteps[0] || 'Test Scenario');

  const featureFile = generateFeatureFile(scenarioName, gherkinSteps, framework, repoPath);
  files.push(featureFile);

  const testFile = await generateSmartTestFile(scenarioName, gherkinSteps, framework, repoPath);
  if (testFile) {
    files.push(testFile);
  }

  return files;
}

function generateFeatureFile(
  scenarioName: string,
  steps: string[],
  framework: FrameworkStructure,
  repoPath: string
): GeneratedTestFile {
  const featureContent = `Feature: ${scenarioName}

  Scenario: ${scenarioName}
${steps.map((s) => `    ${s}`).join('\n')}
`;

  const featureFileName = sanitizeFileName(scenarioName);
  const featuresDir = path.join(repoPath, framework.featureFileLocation);

  if (!fs.existsSync(featuresDir)) {
    fs.mkdirSync(featuresDir, { recursive: true });
  }

  const featurePath = path.join(featuresDir, `${featureFileName}.feature`);

  console.log(`✅ Feature file: ${featurePath}`);

  return {
    path: featurePath,
    content: featureContent,
    type: 'feature',
    fileName: `${featureFileName}.feature`
  };
}

async function generateSmartTestFile(
  scenarioName: string,
  gherkinSteps: string[],
  framework: FrameworkStructure,
  repoPath: string
): Promise<GeneratedTestFile | null> {
  if (!repoPath) return null;

  console.log(`🤖 LLM analyzing steps and mapping to page object methods...`);

  const testCode = await generateTestCodeWithLLM(scenarioName, gherkinSteps, framework);

  if (!testCode) return null;

  const testFileName = sanitizeFileName(scenarioName).replace(/\s+/g, '_');
  const testDir = path.join(repoPath, framework.featureFileLocation);

  if (!fs.existsSync(testDir)) {
    fs.mkdirSync(testDir, { recursive: true });
  }

  const testPath = path.join(testDir, `${testFileName}.spec.ts`);

  console.log(`✅ Test file: ${testPath}`);

  return {
    path: testPath,
    content: testCode,
    type: 'test',
    fileName: `${testFileName}.spec.ts`
  };
}

async function generateTestCodeWithLLM(
  scenarioName: string,
  gherkinSteps: string[],
  framework: FrameworkStructure
): Promise<string> {
  const pageObjectInfo = framework.existingPages
    .map((page) => `- ${page.className} (extends ${page.inheritsFrom}): ${page.methods.map((m) => m.name).join(', ')}`)
    .join('\n');

  // Parse steps to extract actions
  const parsedSteps = gherkinSteps.map(parseStep).filter(s => s !== null);
  const stepsDescription = parsedSteps.map((step: any) => `${step.keyword} ${step.text}`).join('\n');

  const pomClassName = framework.existingPages.length > 0 ? framework.existingPages[0].className : 'Page';
  const pomImportPath = framework.existingPages.length > 0 ? `${framework.pageObjectLocation}/${pomClassName}` : '@playwright/test';

  const prompt = `You are a Playwright Test Code Generator using PAGE OBJECT MODEL (POM).

PAGE OBJECTS AVAILABLE:
${pageObjectInfo}

Base Class: ${framework.baseClassName}
POM Class to Use: ${pomClassName} (at ./${framework.pageObjectLocation}/${pomClassName}.ts)

GHERKIN TEST STEPS:
${stepsDescription}

IMPORTANT INSTRUCTIONS:
1. Import ${pomClassName} from the correct path
2. Instantiate the page object: const pageObj = new ${pomClassName}(page);
3. Call methods on pageObj instead of raw page.click() - use existing methods like pageObj.click(), pageObj.fill(), pageObj.selectOption(), etc
4. For steps that don't match existing methods, add the Playwright code directly (await page.click, await page.fill, etc)
5. Always use async/await
6. Generate a valid describe/test structure

Example structure:
import { test, expect } from '@playwright/test';
import { ${pomClassName} } from './${framework.pageObjectLocation}/${pomClassName}';

describe('${scenarioName}', () => {
  test('${scenarioName}', async ({ page: p }) => {
    const pageObj = new ${pomClassName}(p);
    // Step 1: ...
    await pageObj.existingMethod();
    // Step 2: (if method doesn't exist)
    await p.click('selector');
  });
});

Output ONLY valid TypeScript code. No explanations. No markdown backticks.`;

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

    const code = response.choices[0].message.content;
    const codeStr = typeof code === 'string' ? code : '';
    
    if (!codeStr || codeStr.trim().length === 0) {
      console.warn('⚠️  LLM returned empty code, using fallback');
      return generateFallbackTestCode(scenarioName, gherkinSteps, framework);
    }

    // Clean up code
    let cleanCode = codeStr
      .replace(/```typescript\n?/g, '')
      .replace(/```\n?/g, '')
      .replace(/^```/gm, '')
      .trim();

    // Ensure proper structure
    if (!cleanCode.includes('describe')) {
      console.warn('⚠️  LLM code missing describe block, using fallback');
      return generateFallbackTestCode(scenarioName, gherkinSteps, framework);
    }

    console.log('✅ LLM generated POM-based test code using page object methods');
    return cleanCode;
  } catch (error) {
    console.error('❌ LLM generation failed:', error);
    return generateFallbackTestCode(scenarioName, gherkinSteps, framework);
  }
}

function parseStep(step: string): any {
  const keywords = ['Given', 'When', 'Then', 'And', 'But'];
  for (const kw of keywords) {
    if (step.startsWith(kw)) {
      return {
        keyword: kw,
        text: step.substring(kw.length).trim()
      };
    }
  }
  return { keyword: 'Step', text: step };
}

function generateFallbackTestCode(
  scenarioName: string,
  steps: string[],
  framework: FrameworkStructure
): string {
  const testFileName = sanitizeFileName(scenarioName).replace(/\s+/g, '');
  const pomClassName = framework.existingPages.length > 0 ? framework.existingPages[0].className : 'Page';
  const pomPath = framework.existingPages.length > 0 ? `./${framework.pageObjectLocation}/${pomClassName}` : '@playwright/test';

  let testCode = `import { test, expect } from '@playwright/test';\n`;
  
  if (framework.existingPages.length > 0) {
    testCode += `import { ${pomClassName} } from '${pomPath}';\n\n`;
  } else {
    testCode += `import { Page } from '@playwright/test';\n\n`;
  }

  testCode += `describe('${scenarioName}', () => {\n`;
  testCode += `  test('${scenarioName}', async ({ page: p }) => {\n`;
  
  if (framework.existingPages.length > 0) {
    testCode += `    const pageObj = new ${pomClassName}(p);\n\n`;
  } else {
    testCode += `    const pageObj = p;\n\n`;
  }

  const pageObjectMethods = framework.existingPages.length > 0 
    ? framework.existingPages[0].methods.map(m => m.name.toLowerCase())
    : [];

  steps.forEach((step, index) => {
    const cleanStep = step.replace(/^(Given|When|Then|And|But)\s+/, '').trim();
    testCode += `    // ${cleanStep}\n`;

    // Try to find matching method in page object
    let methodFound = false;
    for (const method of pageObjectMethods) {
      if (cleanStep.toLowerCase().includes(method)) {
        testCode += `    await pageObj.${method}();\n`;
        methodFound = true;
        break;
      }
    }

    // If no method found, generate raw Playwright code
    if (!methodFound) {
      const playCode = generatePlaywrightCode(cleanStep);
      if (playCode) {
        testCode += `    ${playCode}\n`;
      }
    }
  });

  testCode += `  });\n`;
  testCode += `});\n`;

  console.log('✅ Fallback code using POM pattern with page object instantiation');
  return testCode;
}

function generatePlaywrightCode(step: string): string {
  // Navigate/Go to URL
  if (/navigate to|go to|visit|open/i.test(step)) {
    const urlMatch = step.match(/(?:to|visit|open)\s+(?:["'])?(.+?)(?:["'])?$/i);
    if (urlMatch) {
      const url = urlMatch[1].trim().replace(/["']/g, '');
      return `await page.goto('${url}', { waitUntil: 'load' });`;
    }
    return `await page.goto('https://example.com');`;
  }

  // Click on element
  if (/click on|click|press|tap/i.test(step)) {
    const targetMatch = step.match(/(?:on|click)\s+(?:["'])?(.+?)(?:["'])?$/i);
    if (targetMatch) {
      const target = targetMatch[1].trim().replace(/["']/g, '');
      return `await page.click('text=${target}');`;
    }
    return `await page.click('button');`;
  }

  // Fill/Type in field
  if (/fill|enter|type|input|search/i.test(step)) {
    const parts = step.split(/with|into/i);
    if (parts.length >= 2) {
      const value = parts[1].trim().replace(/["']/g, '');
      const field = parts[0].replace(/fill|enter|type|input|search/i, '').trim().replace(/["']/g, '');
      return `await page.fill('input[placeholder="${field}"]', '${value}');`;
    }
    return `await page.fill('input', 'value');`;
  }

  // Select option
  if (/select|choose|pick/i.test(step)) {
    const optionMatch = step.match(/(?:for|select)\s+(?:["'])?(.+?)(?:["'])?$/i);
    if (optionMatch) {
      const option = optionMatch[1].trim().replace(/["']/g, '');
      return `await page.selectOption('select', '${option}');`;
    }
    return `await page.selectOption('select', 'option1');`;
  }

  // Wait for element
  if (/wait for|wait until|expect|should see|validate/i.test(step)) {
    const elementMatch = step.match(/(?:for|until)\s+(?:["'])?(.+?)(?:["'])?$/i);
    if (elementMatch) {
      const element = elementMatch[1].trim().replace(/["']/g, '');
      return `await page.waitForSelector('text=${element}');`;
    }
    return `await page.waitForNavigation();`;
  }

  // Assert/Verify
  if (/assert|verify|confirm|check/i.test(step)) {
    const criteria = step.match(/(?:assert|verify|confirm|check)\s+(.+)$/i);
    if (criteria) {
      const check = criteria[1].trim();
      return `const content = await page.content();\nexpect(content).toContain('${check}');`;
    }
    return `expect(true).toBe(true);`;
  }

  return '';
}

function extractScenarioName(step: string): string {
  const cleanStep = step.replace(/^(Given|When|Then)\s+/, '').trim();
  return cleanStep.replace(/^\d+\.\s+/, '').substring(0, 50);
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^\w\s-]/g, '').replace(/\s+/g, '_').replace(/-+/g, '_').toLowerCase();
}
