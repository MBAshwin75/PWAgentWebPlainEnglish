import * as fs from 'fs';
import * as path from 'path';

export interface PageObjectMethod {
  name: string;
  params: string[];
  description?: string;
}

export interface PageObjectClass {
  name: string;
  filePath: string;
  methods: PageObjectMethod[];
  extendsBasePage: boolean;
}

export interface FrameworkStructure {
  type: 'BDD' | 'POM' | 'MIXED' | 'UNKNOWN';
  testDir: string;
  stepDir?: string;
  pageDir?: string;
  features?: string[];
  pages?: string[];
  pageObjects?: PageObjectClass[]; // New: existing page objects
  testFramework: string; // jest, mocha, playwright test, etc
  structure: {
    bdd: boolean;
    pom: boolean;
    conventions: string[];
  };
  packageJson?: any;
}

/**
 * Analyze framework structure from cloned repo
 */
export async function analyzeFramework(repoPath: string): Promise<FrameworkStructure> {
  console.log(`📊 Analyzing framework structure in: ${repoPath}`);

  const structure: FrameworkStructure = {
    type: 'UNKNOWN',
    testDir: 'tests',
    testFramework: 'jest',
    structure: {
      bdd: false,
      pom: false,
      conventions: []
    }
  };

  // Read package.json to detect test framework
  try {
    const pkgPath = path.join(repoPath, 'package.json');
    if (fs.existsSync(pkgPath)) {
      structure.packageJson = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
      
      const deps = {
        ...structure.packageJson.dependencies,
        ...structure.packageJson.devDependencies
      };

      if (deps['@playwright/test']) structure.testFramework = 'playwright';
      else if (deps['mocha']) structure.testFramework = 'mocha';
      else if (deps['jest']) structure.testFramework = 'jest';
      else if (deps['cypress']) structure.testFramework = 'cypress';
    }
  } catch (e) {
    console.log('⚠️  Could not read package.json');
  }

  // Detect BDD (Gherkin)
  const detectBDD = (dir: string, depth = 0): { features: string[]; stepDir?: string } => {
    const results: { features: string[]; stepDir?: string } = { features: undefined as any, stepDir: undefined };
    results.features = [];
    if (depth > 3) return results;

    try {
      const files = fs.readdirSync(dir);
      
      for (const file of files) {
        const filePath = path.join(dir, file);
        const stat = fs.statSync(filePath);

        if (stat.isDirectory()) {
          const subResults = detectBDD(filePath, depth + 1);
          if (subResults.features && subResults.features.length > 0) {
            results.features.push(...subResults.features);
          }
          if (subResults.stepDir) results.stepDir = subResults.stepDir;
        } else if (file.endsWith('.feature')) {
          results.features.push(filePath);
        } else if (file.includes('steps') && (file.endsWith('.ts') || file.endsWith('.js'))) {
          results.stepDir = path.dirname(filePath);
        }
      }
    } catch (e) {}

    return results;
  };

  // Detect POM (Page Object Model)
  const detectPOM = (dir: string, depth = 0): { pages: string[]; pageDir?: string } => {
    const results: { pages: string[]; pageDir?: string } = { pages: undefined as any, pageDir: undefined };
    results.pages = [];
    if (depth > 3) return results;

    try {
      const files = fs.readdirSync(dir);
      
      for (const file of files) {
        const filePath = path.join(dir, file);
        const stat = fs.statSync(filePath);

        if (stat.isDirectory()) {
          if (file.includes('page') || file.includes('pages') || file.includes('pom')) {
            results.pageDir = filePath;
            try {
              const pageFiles = fs.readdirSync(filePath).filter(f => f.endsWith('.ts') || f.endsWith('.js'));
              results.pages.push(...pageFiles.map(f => path.join(filePath, f)));
            } catch (e) {}
          } else {
            const subResults = detectPOM(filePath, depth + 1);
            if (subResults.pages && subResults.pages.length > 0) {
              results.pages.push(...subResults.pages);
            }
          }
        }
      }
    } catch (e) {}

    return results;
  };

  // Search for tests and pages
  const bddResults = detectBDD(repoPath);
  const pomResults = detectPOM(repoPath);

  structure.features = bddResults.features;
  structure.stepDir = bddResults.stepDir;
  structure.pages = pomResults.pages;
  structure.pageDir = pomResults.pageDir;

  // Determine type
  if (bddResults.features.length > 0 && pomResults.pages.length > 0) {
    structure.type = 'MIXED';
    structure.structure.bdd = true;
    structure.structure.pom = true;
  } else if (bddResults.features.length > 0) {
    structure.type = 'BDD';
    structure.structure.bdd = true;
  } else if (pomResults.pages.length > 0) {
    structure.type = 'POM';
    structure.structure.pom = true;
  }

  // Detect test directories
  const commonTestDirs = ['tests', 'test', '__tests__', 'e2e', 'specs'];
  for (const dir of commonTestDirs) {
    if (fs.existsSync(path.join(repoPath, dir))) {
      structure.testDir = dir;
      break;
    }
  }

  // Detect conventions
  if (bddResults.stepDir) structure.structure.conventions.push(`Steps in: ${path.relative(repoPath, bddResults.stepDir)}`);
  if (pomResults.pageDir) structure.structure.conventions.push(`Pages in: ${path.relative(repoPath, pomResults.pageDir)}`);

  // Extract existing Page Objects and their methods
  if (pomResults.pageDir) {
    structure.pageObjects = await extractPageObjects(pomResults.pageDir);
  }

  console.log(`✅ Framework detected: ${structure.type}, Framework: ${structure.testFramework}`);
  console.log(`   BDD: ${structure.features.length} features, POM: ${structure.pages.length} pages`);
  if (structure.pageObjects && structure.pageObjects.length > 0) {
    console.log(`   📄 Found ${structure.pageObjects.length} page objects with ${structure.pageObjects.reduce((sum, p) => sum + p.methods.length, 0)} methods`);
  }

  return structure;
}

/**
 * Generate test file path based on framework structure
 */
export function generateTestPath(
  repoPath: string,
  framework: FrameworkStructure,
  testName: string,
  step: number
): string {
  if (framework.type === 'BDD' || framework.type === 'MIXED') {
    // Generate .feature file
    return path.join(repoPath, framework.testDir, `${testName}.feature`);
  } else if (framework.type === 'POM') {
    // Generate .test.ts or .spec.ts file
    const ext = framework.packageJson?.scripts?.test?.includes('ts') ? '.ts' : '.js';
    return path.join(repoPath, framework.testDir, `${testName}.test${ext}`);
  } else {
    // Default to TypeScript test
    return path.join(repoPath, framework.testDir, `${testName}.test.ts`);
  }
}

/**
 * Generate template for test based on framework
 */
export interface GeneratedTestFile {
  path: string;
  content: string;
  format: string;
  description: string;
}

export function generateTestTemplate(
  scenarioName: string,
  framework: FrameworkStructure,
  playwrightSteps: Array<{ step: string; code: string }>
): GeneratedTestFile[] {
  const files: GeneratedTestFile[] = [];
  const testNameSnake = scenarioName.toLowerCase().replace(/\s+/g, '_');

  if (framework.type === 'BDD' || framework.type === 'MIXED') {
    // Generate Gherkin feature file
    const featureContent = `Feature: ${scenarioName}

  Scenario: ${scenarioName}
${playwrightSteps.map((s) => `    Given ${s.step}`).join('\n')}`;

    files.push({
      path: path.join(framework.testDir, `${testNameSnake}.feature`),
      content: featureContent,
      format: 'gherkin',
      description: 'Feature file (Gherkin BDD)'
    });

    // If MIXED, also generate TypeScript test file with POM
    if (framework.type === 'MIXED') {
      const testContent = generatePOMTestCode(scenarioName, playwrightSteps);
      files.push({
        path: path.join(framework.testDir, `${testNameSnake}.spec.ts`),
        content: testContent,
        format: 'typescript',
        description: 'Test file (TypeScript with POM)'
      });
    }
  } else {
    // Generate POM/TypeScript format
    const testContent = generatePOMTestCode(scenarioName, playwrightSteps);
    files.push({
      path: path.join(framework.testDir, `${testNameSnake}.spec.ts`),
      content: testContent,
      format: 'typescript',
      description: 'Test file (TypeScript with POM)'
    });
  }

  return files;
}

/**
 * Generate TypeScript test code with POM structure
 */
function generatePOMTestCode(scenarioName: string, playwrightSteps: Array<{ step: string; code: string }>): string {
  let testContent = `import { test, expect, Page } from '@playwright/test';

/**
 * ${scenarioName}
 */
test('${scenarioName}', async ({ page }) => {
`;

  playwrightSteps.forEach((s) => {
    const code = s.code
      .replace(/async \(page\) => \{/, '')
      .replace(/\}$/, '')
      .trim();
    testContent += `  ${code}\n`;
  });

  testContent += `});`;

  return testContent;
}

/**
 * Extract existing Page Objects and their methods from a directory
 */
async function extractPageObjects(pageDir: string): Promise<PageObjectClass[]> {
  const pageObjects: PageObjectClass[] = [];

  const scanDirectory = (dir: string, depth = 0) => {
    if (depth > 3) return; // Limit recursion

    try {
      const files = fs.readdirSync(dir);

      for (const file of files) {
        if (file === 'BasePage.ts' || file === 'base.ts') continue; // Skip base class
        if (!file.endsWith('.ts') && !file.endsWith('.js')) continue;

        const filePath = path.join(dir, file);
        const stats = fs.statSync(filePath);

        if (stats.isDirectory()) {
          scanDirectory(filePath, depth + 1);
        } else if (stats.isFile()) {
          try {
            const content = fs.readFileSync(filePath, 'utf-8');
            const classMatch = content.match(/export\s+class\s+(\w+)\s+extends\s+(\w+)/);

            if (classMatch) {
              const className = classMatch[1];
              const extendsClass = classMatch[2];
              const isExtendingBasePage = extendsClass === 'BasePage';

              // Extract public methods
              const methodRegex = /(?:public\s+)?async\s+(\w+)\s*\([^)]*\)\s*:\s*Promise<([^>]+)>|(?:public\s+)?async\s+(\w+)\s*\(([^)]*)\)|(?:public\s+)?(\w+)\s*\(([^)]*)\)\s*:\s*\w+/g;
              const methods: PageObjectMethod[] = [];
              let match;

              while ((match = methodRegex.exec(content)) !== null) {
                // Skip private methods, getters, setters, and constructor
                if (content.substring(Math.max(0, match.index - 20), match.index).includes('private ')) continue;
                if (/^\s*get\s+\w+/.test(content.substring(match.index))) continue;
                if (/^\s*set\s+\w+/.test(content.substring(match.index))) continue;

                const methodName = match[1] || match[3] || match[5];
                if (methodName === 'constructor') continue;

                const params = (match[2] || match[4] || match[6] || '')
                  .split(',')
                  .map((p) => p.trim())
                  .filter((p) => p && p !== 'void');

                methods.push({
                  name: methodName,
                  params
                });
              }

              if (methods.length > 0) {
                pageObjects.push({
                  name: className,
                  filePath: path.relative(pageDir, filePath),
                  methods,
                  extendsBasePage: isExtendingBasePage
                });
              }
            }
          } catch (e) {
            console.log(`⚠️  Could not parse ${filePath}`);
          }
        }
      }
    } catch (e) {
      // Ignore directory read errors
    }
  };

  scanDirectory(pageDir);
  console.log(`✅ Extracted ${pageObjects.length} page objects`);
  return pageObjects;
}
