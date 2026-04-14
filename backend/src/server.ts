import dotenv from 'dotenv';
import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import { parseBDD, validateBDD } from './utils/bddParser';
import { PlaywrightExecutor } from './utils/playwrightExecutor';
import { chromium } from 'playwright';
import PlaywrightAgent from './utils/playwrightAgent';

// Load environment variables from .env file
dotenv.config();

const app: Express = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb' }));

// Routes

/**
 * Health check endpoint
 */
app.get('/api/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    message: 'BDD Test Backend is running'
  });
});

/**
 * Validate BDD format
 */
app.post('/api/validate', (req: Request, res: Response) => {
  try {
    const { bdd } = req.body;

    if (!bdd) {
      return res.status(400).json({
        valid: false,
        errors: ['BDD content is required']
      });
    }

    const validation = validateBDD(bdd);
    res.json(validation);
  } catch (error) {
    res.status(500).json({
      valid: false,
      errors: [String(error)]
    });
  }
});

/**
 * Parse BDD content
 */
app.post('/api/parse', (req: Request, res: Response) => {
  try {
    const { bdd } = req.body;

    if (!bdd) {
      return res.status(400).json({
        error: 'BDD content is required'
      });
    }

    const validation = validateBDD(bdd);
    if (!validation.valid) {
      return res.status(400).json({
        error: 'Invalid BDD format',
        details: validation.errors
      });
    }

    const parsed = parseBDD(bdd);
    res.json(parsed);
  } catch (error) {
    res.status(500).json({
      error: String(error)
    });
  }
});

/**
 * Execute BDD tests
 */
app.post('/api/execute', async (req: Request, res: Response) => {
  try {
    const { bdd, framework } = req.body;

    if (!bdd) {
      return res.status(400).json({
        error: 'BDD content is required'
      });
    }

    // Validate BDD format
    const validation = validateBDD(bdd);
    if (!validation.valid) {
      return res.status(400).json({
        error: 'Invalid BDD format',
        details: validation.errors
      });
    }

    // Parse BDD
    const parsed = parseBDD(bdd);

    if (parsed.scenarios.length === 0) {
      return res.status(400).json({
        error: 'No scenarios found in BDD'
      });
    }

    // Execute tests with Playwright
    const executor = new PlaywrightExecutor();
    const results = await executor.execute(parsed.scenarios);

    res.json({
      feature: parsed.name,
      framework: framework || null,
      summary: {
        total: results.length,
        passed: results.filter(r => r.status === 'passed').length,
        failed: results.filter(r => r.status === 'failed').length,
        errors: results.filter(r => r.status === 'error').length
      },
      results
    });
  } catch (error) {
    res.status(500).json({
      error: String(error)
    });
  }
});

/**
 * Debug endpoint - see exactly what's happening
 */
app.post('/api/debug-trace', async (req: Request, res: Response) => {
  try {
    const { bdd } = req.body;

    if (!bdd) {
      return res.status(400).json({
        error: 'BDD content is required'
      });
    }

    console.log(`\n📋 DEBUG TRACE - Input BDD:\n${bdd}\n`);

    // Step 1: Validate
    const validation = validateBDD(bdd);
    console.log(`✓ Validation: ${validation.valid ? 'PASSED' : 'FAILED'}`);

    // Step 2: Parse
    const parsed = parseBDD(bdd);
    console.log(`✓ Parsed into ${parsed.scenarios.length} scenario(s)`);

    // Step 3: Show what actions were detected
    const trace: any[] = [];
    for (const scenario of parsed.scenarios) {
      console.log(`\n  📌 Scenario: "${scenario.name}"`);
      for (let i = 0; i < scenario.steps.length; i++) {
        const step = scenario.steps[i];
        console.log(`\n    Step ${i + 1}: "${step.text}"`);
        console.log(`      Keyword: ${step.keyword}`);
        console.log(`      Action: ${step.action}`);
        console.log(`      Target: ${step.target || '(none)'}`);
        console.log(`      Value: ${step.value || '(none)'}`);

        const willUseLLM = step.action === 'unknown';
        console.log(`      ⚙️  LLM will be called: ${willUseLLM ? 'YES ✓' : 'NO ✗ (using parser result)'}`);

        trace.push({
          stepNumber: i + 1,
          text: step.text,
          action: step.action,
          target: step.target,
          value: step.value,
          willUseLLM
        });
      }
    }

    res.json({
      input: bdd,
      validation,
      parsed: {
        name: parsed.name,
        scenarioCount: parsed.scenarios.length,
        scenarios: parsed.scenarios.map(s => ({
          name: s.name,
          stepCount: s.steps.length
        }))
      },
      trace,
      summary: {
        totalSteps: trace.length,
        stepsUsingParser: trace.filter(t => !t.willUseLLM).length,
        stepsUsingLLM: trace.filter(t => t.willUseLLM).length,
        message: `Parser recognized ${trace.filter(t => !t.willUseLLM).length} steps, LLM will handle ${trace.filter(t => t.willUseLLM).length} steps`
      }
    });
  } catch (error) {
    res.status(500).json({
      error: String(error)
    });
  }
});

/**
 * Agent-based planning and execution (like Playwright MCP)
 * Accepts a high-level goal and generates/executes a plan
 */
app.post('/api/agent', async (req: Request, res: Response) => {
  try {
    const { goal, url = 'https://www.google.com' } = req.body;

    if (!goal) {
      return res.status(400).json({
        error: 'Goal is required'
      });
    }

    console.log(`\n🚀 Agent requested for goal: "${goal}"`);

    const browser = await chromium.launch({ headless: false });
    const context = await browser.newContext();
    const page = await context.newPage();
    const agent = new PlaywrightAgent(page);

    try {
      // Step 1: Navigate to initial URL
      await page.goto(url, { waitUntil: 'load' });
      console.log(`Navigated to: ${url}`);

      // Step 2: Generate a plan
      const plan = await agent.planSteps(goal);

      // Step 3: Execute the plan
      const execution = await agent.executePlan(plan);

      res.json({
        success: true,
        goal,
        plan,
        execution,
        message: `✅ Task completed successfully in ${execution.attempts} steps`
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: String(error),
        message: 'Agent execution failed'
      });
    } finally {
      await browser.close();
    }
  } catch (error) {
    res.status(500).json({
      error: String(error)
    });
  }
});

/**
 * List remote branches in a repository
 */
app.post('/api/branches', async (req: Request, res: Response) => {
  try {
    const { repoUrl } = req.body;

    if (!repoUrl) {
      return res.status(400).json({
        error: 'Repository URL is required'
      });
    }

    const { listRemoteBranches } = await import('./utils/gitUtils');

    // List branches
    const branches = await listRemoteBranches(repoUrl);

    res.json({
      success: true,
      branches,
      defaultBranch: branches[0] || 'main',
      message: `Found ${branches.length} branches`
    });
  } catch (error) {
    res.status(500).json({
      error: String(error),
      message: 'Failed to list branches'
    });
  }
});

/**
 * Setup framework endpoint - clone specific branch and use LLM to analyze structure
 */
app.post('/api/framework-setup', async (req: Request, res: Response) => {
  try {
    const { repoUrl, branch = 'main', sshKey } = req.body;

    if (!repoUrl) {
      return res.status(400).json({
        error: 'Repository URL is required'
      });
    }

    const { cloneRepositoryBranch } = await import('./utils/gitUtils');
    const { analyzeFrameworkWithLLM } = await import('./utils/llmFrameworkAnalyzer');

    // Clone the specific branch
    const { localPath, cloned, branch: clonedBranch } = await cloneRepositoryBranch(
      repoUrl,
      branch,
      sshKey
    );

    // Use LLM to deeply analyze framework structure
    const frameworkStructure = await analyzeFrameworkWithLLM(localPath);

    res.json({
      success: true,
      localPath,
      branch: clonedBranch,
      frameworkStructure,
      existingPages: frameworkStructure.existingPages,
      baseClass: frameworkStructure.baseClassName,
      featureLocation: frameworkStructure.featureFileLocation,
      pageLocation: frameworkStructure.pageObjectLocation,
      message: `Framework analyzed: ${frameworkStructure.baseClassName} base class with ${frameworkStructure.existingPages.length} existing page objects`
    });
  } catch (error) {
    res.status(500).json({
      error: String(error),
      message: 'Failed to setup framework'
    });
  }
});

/**
 * Generate and write smart tests using LLM to map steps to existing methods
 */
app.post('/api/write-tests', async (req: Request, res: Response) => {
  try {
    const { localPath, frameworkStructure, scenarioName, bddSteps, sshKey, autoCommit } = req.body;

    if (!localPath || !frameworkStructure || !scenarioName || !bddSteps) {
      return res.status(400).json({
        error: 'Missing required parameters: localPath, frameworkStructure, scenarioName, bddSteps'
      });
    }

    const fs = require('fs');
    const path = require('path');
    const { generateSmartTestFiles } = await import('./utils/smartTestGenerator');

    console.log(`🧠 Generating smart tests using LLM-powered method mapping...`);

    // Generate smart test files (feature file + TypeScript test with method reuse)
    const generatedFiles = await generateSmartTestFiles(bddSteps, frameworkStructure, localPath);

    // Write all generated files
    const writtenFiles: any[] = [];
    for (const fileSpec of generatedFiles) {
      const testFilePath = fileSpec.path;

      // Ensure directory exists
      const testDir = path.dirname(testFilePath);
      if (!fs.existsSync(testDir)) {
        fs.mkdirSync(testDir, { recursive: true });
      }

      // Write test file
      fs.writeFileSync(testFilePath, fileSpec.content);
      console.log(`✅ ${fileSpec.type.toUpperCase()} file written: ${testFilePath}`);

      writtenFiles.push({
        path: testFilePath,
        fileName: fileSpec.fileName,
        type: fileSpec.type,
        relativePath: path.relative(localPath, testFilePath),
        content: fileSpec.content
      });
    }

    // If auto-commit is enabled, commit and push
    let commitResult = null;
    if (autoCommit) {
      const { commitAndPush } = await import('./utils/gitUtils');
      commitResult = await commitAndPush(
        localPath,
        `Add generated tests: ${scenarioName}`,
        sshKey
      );
    }

    res.json({
      success: true,
      files: writtenFiles,
      commitResult,
      message: `✅ ${writtenFiles.length} test file(s) generated successfully! (${writtenFiles.filter(f => f.type === 'feature').length} feature + ${writtenFiles.filter(f => f.type === 'test').length} TypeScript)`
    });
  } catch (error) {
    console.error('Test generation error:', error);
    res.status(500).json({
      error: String(error),
      message: 'Failed to generate and write tests'
    });
  }
});

// Error handling middleware
app.use((err: any, req: Request, res: Response) => {
  console.error('Unhandled error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: err.message
  });
});

/**
 * Global error handlers to prevent process crash on test failures
 */
process.on('unhandledRejection', (reason: any, promise: Promise<any>) => {
  console.error('⚠️  Unhandled Rejection:', reason);
  // DO NOT exit process - let server continue running
});

process.on('uncaughtException', (error: Error) => {
  console.error('⚠️  Uncaught Exception:', error);
  // DO NOT exit process - let server continue running
});

// Start server
app.listen(PORT, () => {
  console.log(`✓ BDD Test Backend is running on http://localhost:${PORT}`);
  console.log(`✓ Available endpoints:`);
  console.log(`  GET  /api/health - Health check`);
  console.log(`  POST /api/validate - Validate BDD format`);
  console.log(`  POST /api/parse - Parse BDD content`);
  console.log(`  POST /api/execute - Execute BDD tests with Playwright`);
  console.log(`  POST /api/debug-trace - See parsing and LLM usage trace`);
  console.log(`  POST /api/agent - Execute with intelligent planning`);
  console.log(`  POST /api/branches - List branches in remote repository`);
  console.log(`  POST /api/framework-setup - Clone branch and analyze framework with LLM`);
  console.log(`  POST /api/write-tests - Generate tests with intelligent method reuse`);
});
