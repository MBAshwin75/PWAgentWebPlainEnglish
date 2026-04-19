import * as fs from 'fs';
import * as path from 'path';
import Groq from 'groq-sdk';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY
});

export interface FrameworkStructure {
  featureFileLocation: string;
  pageObjectLocation: string;
  baseClassName: string;
  baseClassPath: string;
  existingPages: PageObjectInfo[];
  testStructure: string;
  recommendations: string;
}

export interface PageObjectInfo {
  className: string;
  filePath: string;
  methods: MethodInfo[];
  inheritsFrom: string;
}

export interface MethodInfo {
  name: string;
  signature: string;
  description: string;
}

/**
 * Use LLM (Groq) to deeply analyze the Playwright framework structure
 */
export async function analyzeFrameworkWithLLM(repoPath: string): Promise<FrameworkStructure> {
  console.log(`🤖 Using LLM to analyze framework structure...`);

  const structure = scanDirectoryStructure(repoPath);
  const fileContents = readKeyFiles(repoPath);
  const analysis = await getLLMAnalysis(structure, fileContents, repoPath);

  return analysis;
}

function scanDirectoryStructure(repoPath: string): string {
  let result = '';
  const maxDepth = 4;

  function traverse(dir: string, depth = 0) {
    if (depth > maxDepth) return;

    try {
      const files = fs.readdirSync(dir);
      for (const file of files) {
        if (file.startsWith('.') || ['node_modules', 'dist', 'build', '.git'].includes(file)) continue;

        const filePath = path.join(dir, file);
        const stat = fs.statSync(filePath);
        const indent = '  '.repeat(depth);

        if (stat.isDirectory()) {
          result += `${indent}📁 ${file}/\n`;
          traverse(filePath, depth + 1);
        } else if (file.endsWith('.ts') || file.endsWith('.feature') || file.endsWith('.json')) {
          result += `${indent}📄 ${file}\n`;
        }
      }
    } catch (error) {}
  }

  traverse(repoPath);
  return result;
}

function readKeyFiles(repoPath: string): Record<string, string> {
  const files: Record<string, string> = {};

  const pagesDir = path.join(repoPath, 'pages');
  if (fs.existsSync(pagesDir)) {
    const pageFiles = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.ts'));
    for (const file of pageFiles.slice(0, 5)) {
      const filePath = path.join(pagesDir, file);
      try {
        files[`pages/${file}`] = fs.readFileSync(filePath, 'utf-8').substring(0, 2000);
      } catch (error) {}
    }
  }

  const configPath = path.join(repoPath, 'playwright.config.ts');
  if (fs.existsSync(configPath)) {
    files['playwright.config.ts'] = fs.readFileSync(configPath, 'utf-8').substring(0, 1500);
  }

  const packagePath = path.join(repoPath, 'package.json');
  if (fs.existsSync(packagePath)) {
    files['package.json'] = fs.readFileSync(packagePath, 'utf-8');
  }

  const stepsDir = path.join(repoPath, 'steps');
  if (fs.existsSync(stepsDir)) {
    const stepFiles = fs.readdirSync(stepsDir).filter((f) => f.endsWith('.ts'));
    for (const file of stepFiles.slice(0, 3)) {
      const filePath = path.join(stepsDir, file);
      try {
        files[`steps/${file}`] = fs.readFileSync(filePath, 'utf-8').substring(0, 1500);
      } catch (error) {}
    }
  }

  return files;
}

async function getLLMAnalysis(
  structure: string,
  fileContents: Record<string, string>,
  repoPath: string
): Promise<FrameworkStructure> {
  const fileList = Object.entries(fileContents)
    .map(([name, content]) => `--- File: ${name} ---\n${content}`)
    .join('\n\n');

  const prompt = `Analyze this Playwright test framework. Provide JSON with:
{
  "featureFileLocation": "path/to/features (where BDD feature files go)",
  "pageObjectLocation": "pages (where page object classes go)",
  "baseClassName": "BasePage or base class name",
  "baseClassPath": "relative/path/to/base/class.ts",
  "analysis": "brief analysis",
  "recommendations": "how to place tests"
}

STRUCTURE:
${structure}

FILES:
${fileList}

Respond ONLY with JSON, no markdown.`;

  try {
    const response = await groq.chat.completions.create({
      model: 'openai/gpt-oss-120b',
      max_tokens: 1500,
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ]
    });

    const responseText = response.choices[0].message.content;

    let llmData;
    try {
      const jsonMatch = typeof responseText === 'string' ? responseText.match(/\{[\s\S]*\}/) : null;
      llmData = jsonMatch ? JSON.parse(jsonMatch[0]) : JSON.parse(responseText as any);
    } catch (parseError) {
      console.error('Failed to parse LLM response');
      return getDefaultFrameworkStructure(repoPath);
    }

    const existingPages = extractExistingPageObjects(repoPath, llmData.pageObjectLocation);

    return {
      featureFileLocation: llmData.featureFileLocation || 'tests/features',
      pageObjectLocation: llmData.pageObjectLocation || 'pages',
      baseClassName: llmData.baseClassName || 'BasePage',
      baseClassPath: llmData.baseClassPath || 'pages/BasePage.ts',
      existingPages,
      testStructure: `Framework: ${llmData.analysis || 'Playwright'}`,
      recommendations: llmData.recommendations || 'Tests in appropriate locations'
    };
  } catch (error) {
    console.error('LLM analysis failed:', error);
    return getDefaultFrameworkStructure(repoPath);
  }
}

function extractExistingPageObjects(
  repoPath: string,
  pageLocationHint: string
): PageObjectInfo[] {
  const pages: PageObjectInfo[] = [];
  const pageDir = path.join(repoPath, pageLocationHint || 'pages');

  if (!fs.existsSync(pageDir)) return pages;

  const files = fs.readdirSync(pageDir).filter((f) => f.endsWith('.ts') && f !== 'BasePage.ts');

  for (const file of files) {
    const filePath = path.join(pageDir, file);
    const content = fs.readFileSync(filePath, 'utf-8');

    const classMatch = content.match(/export\s+class\s+(\w+)/);
    if (!classMatch) continue;

    const className = classMatch[1];
    const extendsMatch = content.match(/extends\s+(\w+)/);
    const inheritsFrom = extendsMatch ? extendsMatch[1] : 'Object';

    const methodMatches = content.matchAll(/(?:async\s+)?(\w+)\s*\([^)]*\)\s*(?::\s*[^{]*)?{/g);
    const methods: MethodInfo[] = [];

    for (const match of methodMatches) {
      const methodName = match[1];
      if (methodName !== 'constructor' && !methodName.match(/^[A-Z]/)) {
        methods.push({
          name: methodName,
          signature: match[0],
          description: `Method in ${className}`
        });
      }
    }

    pages.push({
      className,
      filePath: file,
      methods,
      inheritsFrom
    });
  }

  return pages;
}

function getDefaultFrameworkStructure(repoPath: string): FrameworkStructure {
  const existingPages = extractExistingPageObjects(repoPath, 'pages');

  return {
    featureFileLocation: 'tests/features',
    pageObjectLocation: 'pages',
    baseClassName: 'BasePage',
    baseClassPath: 'pages/BasePage.ts',
    existingPages,
    testStructure: 'Playwright framework with Page Object Model',
    recommendations: 'Tests in tests directory with page objects in pages directory'
  };
}
