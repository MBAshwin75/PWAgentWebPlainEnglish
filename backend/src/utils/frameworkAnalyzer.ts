import * as fs from 'fs';
import * as path from 'path';

export interface FrameworkStructure {
  type: 'BDD' | 'POM' | 'MIXED' | 'UNKNOWN';
  testDir: string;
  stepDir?: string;
  pageDir?: string;
  features?: string[];
  pages?: string[];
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

  console.log(`✅ Framework detected: ${structure.type}, Framework: ${structure.testFramework}`);
  console.log(`   BDD: ${structure.features.length} features, POM: ${structure.pages.length} pages`);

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
export function generateTestTemplate(
  scenarioName: string,
  framework: FrameworkStructure,
  playwrightSteps: Array<{ step: string; code: string }>
): { content: string; format: string } {
  if (framework.type === 'BDD' || framework.type === 'MIXED') {
    // Generate Gherkin format
    const featureContent = `Feature: ${scenarioName}

  Scenario: ${scenarioName}
${playwrightSteps.map((s) => `    Given ${s.step}`).join('\n')}`;

    return {
      content: featureContent,
      format: 'gherkin'
    };
  } else {
    // Generate POM/TypeScript format
    let testContent = `import { test, expect } from '@playwright/test';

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

    return {
      content: testContent,
      format: 'typescript'
    };
  }
}
