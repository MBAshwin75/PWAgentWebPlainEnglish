import dotenv from 'dotenv';

// Load environment variables from .env file FIRST, before any other imports
dotenv.config();

import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import { parseBDD, validateBDD } from './utils/bddParser';
import { PlaywrightExecutor } from './utils/playwrightExecutor';
import { chromium } from 'playwright';
import PlaywrightAgent from './utils/playwrightAgent';
import { listRemoteBranches, cloneRepositoryBranch, commitAndPush } from './utils/gitUtils';
import { analyzeFrameworkWithLLM } from './utils/llmFrameworkAnalyzer';
import { generateSmartTestFiles } from './utils/smartTestGenerator';
import { generateFromWorkingCode, generateFromWorkingCodeWithFrameworkDocs } from './utils/intelligentTestGenerator';
import { generateFrameworkDocumentation } from './utils/frameworkDocGenerator';
import { BASE_PAGE_TEMPLATE, FRAMEWORK_MD_TEMPLATE } from './utils/basePageTemplate';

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
      sshKey: sshKey || undefined,  // ✅ Include SSH key for later commits/pushes
      repoUrl: repoUrl,  // ✅ Include repo URL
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
      try {
        commitResult = await commitAndPush(
          localPath,
          `Add generated tests: ${scenarioName}`,
          sshKey  // ✅ Pass SSH key
        );
        console.log(`✅ Committed and pushed`);
      } catch (commitErr) {
        console.error(`⚠️  Auto-commit failed:`, commitErr);
        commitResult = {
          success: false,
          error: String(commitErr),
          message: 'Generated tests written but commit/push failed'
        };
      }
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

/**
 * Intelligent test generation using actual working code
 * Reads working Playwright code + framework structure to generate smart page classes and feature files
 */
app.post('/api/intelligent-generate', async (req: Request, res: Response) => {
  try {
    const { workingCode, frameworkStructure, scenarioName, localPath } = req.body;

    if (!workingCode || !frameworkStructure || !scenarioName || !localPath) {
      return res.status(400).json({
        error: 'Missing required parameters: workingCode, frameworkStructure, scenarioName, localPath'
      });
    }

    console.log(`🧠 Starting intelligent test generation from working code...`);

    // Generate files using actual working code
    const generatedFiles = await generateFromWorkingCode(
      workingCode,
      frameworkStructure,
      scenarioName,
      localPath
    );

    const fs = require('fs');
    const path = require('path');

    // Write all generated files
    const writtenFiles: any[] = [];
    
    for (const fileType of ['featureFile', 'pageClass', 'testFile']) {
      const fileSpec = (generatedFiles as any)[fileType];
      
      const testDir = path.dirname(fileSpec.path);
      if (!fs.existsSync(testDir)) {
        fs.mkdirSync(testDir, { recursive: true });
      }

      fs.writeFileSync(fileSpec.path, fileSpec.content);
      console.log(`✅ ${fileType.toUpperCase()} written: ${fileSpec.path}`);

      writtenFiles.push({
        path: fileSpec.path,
        fileName: fileSpec.fileName,
        type: fileType === 'featureFile' ? 'feature' : 'test',
        relativePath: path.relative(localPath, fileSpec.path),
        content: fileSpec.content
      });
    }

    res.json({
      success: true,
      files: writtenFiles,
      message: `✅ Generated intelligent tests: 1 feature file + 1 page class + 1 test file from working code`
    });
  } catch (error) {
    console.error('Intelligent generation error:', error);
    res.status(500).json({
      error: String(error),
      message: 'Failed to generate intelligent tests'
    });
  }
});

/**
 * Edit generated files with custom instructions and commit
 */
app.post('/api/edit-and-commit', async (req: Request, res: Response) => {
  try {
    const { 
      localPath, 
      files, // Array of { path, content }
      customInstructions,
      commitMessage, 
      sshKey, 
      autoCommit 
    } = req.body;

    if (!localPath || !files || !Array.isArray(files)) {
      return res.status(400).json({
        error: 'Missing required parameters: localPath, files'
      });
    }

    const fs = require('fs');
    const path = require('path');

    console.log(`📝 Writing ${files.length} edited file(s) to repository...`);

    // Write all edited files
    const writtenFiles: any[] = [];
    for (const file of files) {
      if (!file.path || !file.content) continue;

      try {
        const fullPath = file.path.startsWith('/') ? file.path : path.join(localPath, file.path);
        
        // Ensure directory exists
        const dir = path.dirname(fullPath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }

        // Write file
        fs.writeFileSync(fullPath, file.content, 'utf-8');
        console.log(`✅ Written: ${fullPath}`);

        writtenFiles.push({
          path: file.path,
          fullPath: fullPath,
          status: 'written'
        });
      } catch (writeError) {
        console.error(`❌ Failed to write ${file.path}:`, writeError);
        writtenFiles.push({
          path: file.path,
          status: 'error',
          error: String(writeError)
        });
      }
    }

    // If auto-commit is enabled, commit and push
    let commitResult = null;
    if (autoCommit && commitMessage) {
      try {
        commitResult = await commitAndPush(
          localPath,
          commitMessage,
          sshKey
        );
        console.log(`✅ Committed and pushed: ${commitMessage}`);
      } catch (commitError) {
        console.error('❌ Git commit/push failed:', commitError);
        // Don't fail the whole request if commit fails
        commitResult = {
          success: false,
          error: String(commitError)
        };
      }
    }

    res.json({
      success: true,
      message: `✅ ${writtenFiles.filter(f => f.status === 'written').length} file(s) written successfully!`,
      files: writtenFiles,
      commitResult: commitResult || { message: 'No auto-commit performed' },
      customInstructions
    });
  } catch (error) {
    console.error('Edit and commit error:', error);
    res.status(500).json({
      error: String(error),
      message: 'Failed to edit and commit files'
    });
  }
});

// Generate comprehensive framework documentation
app.post('/api/generate-framework-docs', async (req: Request, res: Response) => {
  try {
    const { repoPath, localPath } = req.body;
    const pathToUse = localPath || repoPath;

    if (!pathToUse) {
      return res.status(400).json({
        error: 'repoPath or localPath required'
      });
    }

    console.log(`📚 Generating framework documentation for: ${pathToUse}`);
    const frameworkDoc = await generateFrameworkDocumentation(pathToUse);

    res.json({
      success: true,
      frameworkDoc: frameworkDoc,
      message: '✅ Framework documentation generated successfully'
    });
  } catch (error) {
    console.error('Framework doc generation error:', error);
    res.status(500).json({
      error: String(error),
      message: 'Failed to generate framework documentation'
    });
  }
});

// Generate tests using framework documentation to map methods intelligently
app.post('/api/generate-smart-from-working-code-with-docs', async (req: Request, res: Response) => {
  try {
    const { repoPath, localPath, workingCodeSteps, scenarioName, frameworkStructure, frameworkDoc, sshKey, autoCommit } = req.body;
    const pathToUse = localPath || repoPath;

    // Validate required fields with proper array checking
    if (!pathToUse) {
      return res.status(400).json({
        error: 'Repository path (repoPath or localPath) is required'
      });
    }

    if (!Array.isArray(workingCodeSteps) || workingCodeSteps.length === 0) {
      return res.status(400).json({
        error: 'Working code steps required - run tests first to capture executed code'
      });
    }

    if (!scenarioName || typeof scenarioName !== 'string') {
      return res.status(400).json({
        error: 'Scenario name is required and must be a string'
      });
    }

    if (!frameworkDoc) {
      console.warn('⚠️  No framework doc provided, generating one...');
      const generatedDoc = await generateFrameworkDocumentation(pathToUse);
      
      const generatedFiles = await generateFromWorkingCodeWithFrameworkDocs(
        workingCodeSteps,
        frameworkStructure,
        generatedDoc,
        scenarioName,
        pathToUse
      );

      // Transform to frontend format
      const fs = require('fs');
      const path = require('path');
      
      // Create BasePage.ts if it doesn't exist
      const basePagePath = path.join(pathToUse, frameworkStructure.pageObjectLocation, 'BasePage.ts');
      if (!fs.existsSync(basePagePath)) {
        fs.writeFileSync(basePagePath, BASE_PAGE_TEMPLATE);
        console.log(`✅ Created BasePage.ts at ${basePagePath}`);
      }
      
      // Create FRAMEWORK.md if it doesn't exist
      const frameworkMdPath = path.join(pathToUse, 'FRAMEWORK.md');
      if (!fs.existsSync(frameworkMdPath)) {
        fs.writeFileSync(frameworkMdPath, FRAMEWORK_MD_TEMPLATE);
        console.log(`✅ Created FRAMEWORK.md at ${frameworkMdPath}`);
      }
      
      const formattedFiles = [
        {
          path: generatedFiles.featureFile.path,
          fileName: generatedFiles.featureFile.fileName,
          type: 'feature' as const,
          relativePath: path.relative(pathToUse, generatedFiles.featureFile.path),
          content: generatedFiles.featureFile.content
        },
        {
          path: generatedFiles.pageClass.path,
          fileName: generatedFiles.pageClass.fileName,
          type: 'test' as const,
          relativePath: path.relative(pathToUse, generatedFiles.pageClass.path),
          content: generatedFiles.pageClass.content
        },
        {
          path: generatedFiles.testFile.path,
          fileName: generatedFiles.testFile.fileName,
          type: 'test' as const,
          relativePath: path.relative(pathToUse, generatedFiles.testFile.path),
          content: generatedFiles.testFile.content
        }
      ];

      // Auto-commit if requested
      let commitResult = null;
      if (autoCommit) {
        try {
          commitResult = await commitAndPush(
            pathToUse,
            `feat: Add AI-generated smart tests for ${scenarioName}`,
            sshKey  // ✅ Pass SSH key
          );
          console.log(`✅ Committed and pushed`);
        } catch (commitErr) {
          console.error(`⚠️  Auto-commit failed:`, commitErr);
          commitResult = {
            success: false,
            error: String(commitErr),
            message: 'Generated tests written but commit/push failed'
          };
        }
      }

      return res.json({
        success: true,
        files: formattedFiles,
        frameworkDoc: generatedDoc,
        commitResult,
        message: '✅ Generated smart tests using framework documentation'
      });
    }

    console.log(`🧠 Generating smart tests from working code with framework docs...`);
    const generatedFiles = await generateFromWorkingCodeWithFrameworkDocs(
      workingCodeSteps,
      frameworkStructure,
      frameworkDoc,
      scenarioName,
      pathToUse
    );

    // Transform to frontend format
    const fs = require('fs');
    const path = require('path');
    
    // Create BasePage.ts if it doesn't exist
    const basePagePath = path.join(pathToUse, frameworkStructure.pageObjectLocation, 'BasePage.ts');
    if (!fs.existsSync(basePagePath)) {
      fs.writeFileSync(basePagePath, BASE_PAGE_TEMPLATE);
      console.log(`✅ Created BasePage.ts at ${basePagePath}`);
    }
    
    // Create FRAMEWORK.md if it doesn't exist
    const frameworkMdPath = path.join(pathToUse, 'FRAMEWORK.md');
    if (!fs.existsSync(frameworkMdPath)) {
      fs.writeFileSync(frameworkMdPath, FRAMEWORK_MD_TEMPLATE);
      console.log(`✅ Created FRAMEWORK.md at ${frameworkMdPath}`);
    }
    
    const formattedFiles = [
      {
        path: generatedFiles.featureFile.path,
        fileName: generatedFiles.featureFile.fileName,
        type: 'feature' as const,
        relativePath: path.relative(pathToUse, generatedFiles.featureFile.path),
        content: generatedFiles.featureFile.content
      },
      {
        path: generatedFiles.pageClass.path,
        fileName: generatedFiles.pageClass.fileName,
        type: 'test' as const,
        relativePath: path.relative(pathToUse, generatedFiles.pageClass.path),
        content: generatedFiles.pageClass.content
      },
      {
        path: generatedFiles.testFile.path,
        fileName: generatedFiles.testFile.fileName,
        type: 'test' as const,
        relativePath: path.relative(pathToUse, generatedFiles.testFile.path),
        content: generatedFiles.testFile.content
      }
    ];

    // Auto-commit if requested
    let commitResult = null;
    if (autoCommit) {
      try {
        commitResult = await commitAndPush(
          pathToUse,
          `feat: Add AI-generated smart tests for ${scenarioName}`,
          sshKey  // ✅ Pass SSH key
        );
        console.log(`✅ Committed and pushed`);
      } catch (commitErr) {
        console.error(`⚠️  Auto-commit failed:`, commitErr);
        commitResult = {
          success: false,
          error: String(commitErr),
          message: 'Generated tests written but commit/push failed'
        };
      }
    }

    res.json({
      success: true,
      files: formattedFiles,
      commitResult,
      message: '✅ Generated smart tests using framework documentation'
    });
  } catch (error) {
    console.error('Smart generation error:', error);
    res.status(500).json({
      error: String(error),
      message: 'Failed to generate smart tests'
    });
  }
});

// Error handling middleware
app.use((err: any, req: Request, res: Response, next: any) => {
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
