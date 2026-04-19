import * as fs from 'fs';
import * as path from 'path';
import Groq from 'groq-sdk';

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY
});

export interface FrameworkDoc {
  markdownContent: string;
  baseClass: {
    name: string;
    filePath: string;
    methods: Array<{ name: string; signature: string; description: string }>;
  };
  pageObjects: Array<{
    name: string;
    filePath: string;
    inheritsFrom: string;
    methods: Array<{ name: string; signature: string; description: string }>;
  }>;
  conventions: string[];
  recommendations: string[];
}

/**
 * Generate comprehensive framework documentation using LLM
 */
export async function generateFrameworkDocumentation(repoPath: string): Promise<FrameworkDoc> {
  console.log(`📚 Analyzing framework structure and generating documentation...`);

  // Read all relevant files
  const sourceContent = readSourceFiles(repoPath);
  
  // Use LLM to analyze and understand
  const analysis = await analyzeFrameworkWithLLM(sourceContent, repoPath);
  
  // Generate markdown documentation
  const markdownContent = generateMarkdown(analysis);
  
  return {
    markdownContent,
    baseClass: analysis.baseClass,
    pageObjects: analysis.pageObjects,
    conventions: analysis.conventions,
    recommendations: analysis.recommendations
  };
}

function readSourceFiles(repoPath: string): string {
  let content = '';
  
  // Read base classes
  const basePath = path.join(repoPath, 'pages');
  if (fs.existsSync(basePath)) {
    const files = fs.readdirSync(basePath).filter(f => f.endsWith('.ts'));
    for (const file of files) {
      const filePath = path.join(basePath, file);
      const fileContent = fs.readFileSync(filePath, 'utf-8');
      content += `\n\n=== FILE: ${file} ===\n${fileContent}`;
    }
  }

  // Read test examples
  const testsPath = path.join(repoPath, 'tests');
  if (fs.existsSync(testsPath)) {
    const files = fs.readdirSync(testsPath).filter(f => f.endsWith('.ts') || f.endsWith('.spec.ts'));
    for (const file of files.slice(0, 3)) { // First 3 test files
      const filePath = path.join(testsPath, file);
      const fileContent = fs.readFileSync(filePath, 'utf-8');
      content += `\n\n=== TEST EXAMPLE: ${file} ===\n${fileContent.substring(0, 2000)}`;
    }
  }

  // Read playwright config
  const configPath = path.join(repoPath, 'playwright.config.ts');
  if (fs.existsSync(configPath)) {
    const fileContent = fs.readFileSync(configPath, 'utf-8');
    content += `\n\n=== CONFIG: playwright.config.ts ===\n${fileContent}`;
  }

  // Read package.json
  const pkgPath = path.join(repoPath, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const fileContent = fs.readFileSync(pkgPath, 'utf-8');
    content += `\n\n=== CONFIG: package.json ===\n${fileContent}`;
  }

  return content;
}

async function analyzeFrameworkWithLLM(sourceContent: string, repoPath: string): Promise<any> {
  const prompt = `Analyze this Playwright testing framework and provide structured documentation.

SOURCE CODE:
${sourceContent}

Provide DETAILED analysis in JSON format with:
1. Base class name, file location, all public methods with signatures and what they do
2. All page objects: name, inheritance, their methods
3. Key conventions (how tests are structured, naming patterns)
4. Best practices recommendations

JSON RESPONSE ONLY - no markdown:
{
  "baseClass": {
    "name": "...",
    "filePath": "...",
    "description": "...",
    "methods": [{"name": "...", "signature": "...", "description": "..."}]
  },
  "pageObjects": [{"name": "...", "filePath": "...", "inheritsFrom":"...", "methods": [...]}],
  "conventions": ["..."],
  "recommendations": ["..."]
}`;

  try {
    const response = await groq.chat.completions.create({
      model: 'openai/gpt-oss-120b',
      max_tokens: 4000,
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ]
    });

    const responseText = response.choices[0].message.content || '';
    
    // Extract JSON from response
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('No JSON found in response');
    }

    return JSON.parse(jsonMatch[0]);
  } catch (error) {
    console.error('❌ LLM analysis failed:', error);
    throw error;
  }
}

function generateMarkdown(analysis: any): string {
  let md = `# Playwright Test Framework Documentation\n\n`;

  // Base Class Section
  md += `## Base Class: ${analysis.baseClass.name}\n\n`;
  md += `**Location**: \`${analysis.baseClass.filePath}\`\n\n`;
  md += `${analysis.baseClass.description || 'Foundation class for all page objects.'}\n\n`;
  
  md += `### Base Class Methods\n\n`;
  for (const method of analysis.baseClass.methods || []) {
    md += `- **${method.name}**\n`;
    md += `  - Signature: \`${method.signature}\`\n`;
    md += `  - ${method.description}\n\n`;
  }

  // Page Objects Section
  md += `## Page Objects\n\n`;
  for (const pageObj of analysis.pageObjects || []) {
    md += `### ${pageObj.name}\n\n`;
    md += `**Location**: \`${pageObj.filePath}\`\n`;
    md += `**Extends**: \`${pageObj.inheritsFrom}\`\n\n`;
    
    md += `**Methods**:\n`;
    for (const method of pageObj.methods || []) {
      md += `- **${method.name}**: ${method.description}\n`;
      md += `  \`${method.signature}\`\n\n`;
    }
  }

  // Conventions
  md += `## Framework Conventions\n\n`;
  for (const conv of analysis.conventions || []) {
    md += `- ${conv}\n`;
  }
  md += `\n`;

  // Recommendations
  md += `## Best Practices\n\n`;
  for (const rec of analysis.recommendations || []) {
    md += `- ${rec}\n`;
  }

  return md;
}
