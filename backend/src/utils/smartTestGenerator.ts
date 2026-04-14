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

  const stepsToImplement = gherkinSteps.map((step) => `- ${step}`).join('\n');

  const prompt = `Generate TypeScript test code for Playwright that:
1. Reuses EXISTING page object methods
2. Creates new methods only if needed
3. Follows Playwright best practices

PAGE OBJECTS:
${pageObjectInfo}

GHERKIN STEPS:
${stepsToImplement}

Base Class: ${framework.baseClassName}
Scenario: ${scenarioName}

Generate ONLY valid TypeScript code. No markdown. No explanations.
Start with imports, then test class.`;

  try {
    const response = await groq.chat.completions.create({
      model: 'mixtral-8x7b-32768',
      max_tokens: 2000,
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ]
    });

    const code = response.choices[0].message.content;
    const codeStr = typeof code === 'string' ? code : '';
    return codeStr.replace(/```typescript\n?/g, '').replace(/```\n?/g, '').trim();
  } catch (error) {
    console.error('LLM generation failed:', error);
    return generateFallbackTestCode(scenarioName, gherkinSteps, framework);
  }
}

function generateFallbackTestCode(
  scenarioName: string,
  steps: string[],
  framework: FrameworkStructure
): string {
  const className = sanitizeFileName(scenarioName).replace(/\s+/g, '');
  const baseClass = framework.baseClassName;

  let testCode = `import { test, expect } from '@playwright/test';\n`;

  if (framework.existingPages.length > 0) {
    framework.existingPages.slice(0, 3).forEach((page) => {
      testCode += `import { ${page.className} } from '../pages/${page.className}';\n`;
    });
  }

  testCode += `\nimport { Page } from '@playwright/test';\n\n`;
  testCode += `describe('${scenarioName}', () => {\n`;
  testCode += `  let page: Page;\n`;

  if (framework.existingPages.length > 0) {
    framework.existingPages.slice(0, 3).forEach((page) => {
      testCode += `  let ${page.className.charAt(0).toLowerCase() + page.className.slice(1)}: ${page.className};\n`;
    });
  }

  testCode += `\n  beforeEach(async ({ page: p }) => {\n`;
  testCode += `    page = p;\n`;

  if (framework.existingPages.length > 0) {
    framework.existingPages.slice(0, 3).forEach((page) => {
      testCode += `    ${page.className.charAt(0).toLowerCase() + page.className.slice(1)} = new ${page.className}(page);\n`;
    });
  }

  testCode += `  });\n\n`;
  testCode += `  test('${scenarioName}', async () => {\n`;

  steps.forEach((step, index) => {
    const cleanStep = step.replace(/^(Given|When|Then|And|But)\s+/, '').trim();
    testCode += `    // Step ${index + 1}: ${cleanStep}\n`;
    testCode += `    // TODO: Implement\n`;
  });

  testCode += `  });\n`;
  testCode += `});\n`;

  return testCode;
}

function extractScenarioName(step: string): string {
  const cleanStep = step.replace(/^(Given|When|Then)\s+/, '').trim();
  return cleanStep.replace(/^\d+\.\s+/, '').substring(0, 50);
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^\w\s-]/g, '').replace(/\s+/g, '_').replace(/-+/g, '_').toLowerCase();
}
