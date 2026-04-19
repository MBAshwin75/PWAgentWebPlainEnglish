import { chromium, Browser, Page } from 'playwright';
import { ParsedStep, ParsedScenario } from './bddParser';
import { convertPlainEnglishToAction, convertActionIntentToParsedStep, parseWithFallback, generatePlaywrightCode, DOMSnapshot } from './groqConverter';
import PlaywrightAgent from './playwrightAgent';
import PlaywrightTools from './playwrightTools';

export interface ExecutionResult {
  status: 'passed' | 'failed' | 'error';
  message: string;
  stepResults: StepResult[];
  duration: number;
  screenshots?: string[];
}

export interface StepResult {
  step: string;
  keyword: string;
  status: 'passed' | 'failed' | 'error';
  message?: string;
  error?: string;
  playwrightCode?: string;
  codeExplanation?: string;
}

export class PlaywrightExecutor {
  private browser: Browser | null = null;
  private context: any = null; // Keep context alive!
  private page: Page | null = null;
  private screenshots: string[] = [];

  async execute(scenarios: ParsedScenario[]): Promise<ExecutionResult[]> {
    const results: ExecutionResult[] = [];

    try {
      this.browser = await chromium.launch({ headless: false }); // headful mode
      
      // Create ONE context for all scenarios - keep it alive
      this.context = await this.browser.newContext();
      this.page = await this.context.newPage();
      if (this.page) {
        await this.page.setViewportSize({ width: 1280, height: 720 });
      }

      for (const scenario of scenarios) {
        const result = await this.executeScenario(scenario);
        results.push(result);
      }
    } catch (error) {
      console.error('Executor error:', error);
    } finally {
      if (this.context) {
        await this.context.close();
      }
      if (this.browser) {
        await this.browser.close();
      }
    }

    return results;
  }

  /**
   * Wait for page navigation to complete and page to be ready
   */
  private async waitForPageReady(): Promise<void> {
    if (!this.page) return;
    
    try {
      // Wait for navigation to complete
      await this.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {
        // Timeout is ok, continue anyway
      });
      
      // Give page a bit more time to settle
      await new Promise(r => setTimeout(r, 500));
    } catch (error) {
      console.log('ℹ️  Page ready wait completed or timed out (continuing anyway)');
    }
  }

  /**
   * Capture DOM snapshot for intelligent code generation
   */
  private async captureDOMSnapshot(): Promise<DOMSnapshot> {
    if (!this.page) throw new Error('Page not initialized');

    try {
      console.log('📸 Capturing DOM snapshot...');

      const snapshot = await this.page.evaluate(() => {
        // @ts-ignore - code runs in browser context
        const document = window.document;
        
        // Get all buttons
        // @ts-ignore
        const buttons = Array.from(document.querySelectorAll('button, [role="button"], .btn, [type="submit"]'))
          .map((btn: any) => ({
            text: (btn.textContent || btn.innerText || btn.getAttribute('aria-label') || '').trim().substring(0, 50),
            selector: btn.id ? `#${btn.id}` : btn.className ? `.${btn.className.split(' ')[0]}` : 'button'
          }))
          .filter((b: any) => b.text.length > 0);

        // Get all links
        // @ts-ignore
        const links = Array.from(document.querySelectorAll('a, [role="link"]'))
          .map((link: any) => ({
            text: (link.textContent || link.innerText || '').trim().substring(0, 50),
            url: link.href || '',
            selector: link.id ? `#${link.id}` : 'a'
          }))
          .filter((l: any) => l.text.length > 0);

        // Get all inputs
        // @ts-ignore
        const inputs = Array.from(document.querySelectorAll('input, textarea'))
          .map((input: any) => ({
            placeholder: input.placeholder || '',
            type: input.type || 'text',
            selector: input.id ? `#${input.id}` : input.name ? `[name="${input.name}"]` : 'input'
          }));

        // Get page text
        // @ts-ignore
        const pageText = (document.body?.innerText || '').substring(0, 2000);

        return { buttons: buttons.slice(0, 15), links: links.slice(0, 15), inputs, pageText };
      });

      const result: DOMSnapshot = {
        url: this.page.url(),
        title: await this.page.title(),
        buttons: snapshot.buttons,
        links: snapshot.links,
        inputs: snapshot.inputs,
        selects: [], // Can be expanded
        pageText: snapshot.pageText
      };

      console.log(`✅ DOM Snapshot: ${result.buttons.length} buttons, ${result.links.length} links, ${result.inputs.length} inputs`);
      return result;
    } catch (error) {
      console.error('⚠️  DOM snapshot capture failed:', error);
      return {
        url: this.page?.url() || '',
        title: '',
        buttons: [],
        links: [],
        inputs: [],
        selects: [],
        pageText: ''
      };
    }
  }

  private async executeScenario(scenario: ParsedScenario): Promise<ExecutionResult> {
    const startTime = Date.now();
    const stepResults: StepResult[] = [];
    let scenario_status: 'passed' | 'failed' | 'error' = 'passed';

    try {
      // Page already initialized in execute() method, no need to create here

      for (let i = 0; i < scenario.steps.length; i++) {
        const step = scenario.steps[i];
        const isFirstStep = i === 0;
        
        try {
          console.log(`\n━━━━━━━━━━━━━━━━━━━━━ STEP ${i + 1}/${scenario.steps.length} ━━━━━━━━━━━━━━━━━━━━━`);
          
          // Use new DOM-aware execution
          const { result } = await this.executeStepWithDOM(step, isFirstStep);
          stepResults.push(result);
          
          if (result.status === 'failed' || result.status === 'error') {
            scenario_status = 'failed';
          }
        } catch (error) {
          console.error(`❌ Step execution error:`, error);
          stepResults.push({
            step: step.text,
            keyword: step.keyword,
            status: 'error',
            error: String(error)
          });
          scenario_status = 'failed';
        }
      }
    } catch (error) {
      scenario_status = 'error';
      stepResults.push({
        step: 'Scenario Setup',
        keyword: 'Setup',
        status: 'error',
        error: String(error)
      });
    }

    const duration = Date.now() - startTime;

    return {
      status: scenario_status,
      message: `Scenario: ${scenario.name}`,
      stepResults,
      duration,
      screenshots: this.screenshots
    };
  }

  /**
   * Execute action using PlaywrightTools with smart element finding
   */
  private async executeActionWithTools(action: string, target: string, value: string): Promise<string> {
    if (!this.page) throw new Error('Page not initialized');
    
    const tools = new PlaywrightTools(this.page);
    
    switch (action.toLowerCase()) {
      case 'navigate':
      case 'goto':
        let url = value || target;
        if (url && !url.startsWith('http')) url = 'https://' + url;
        await tools.goto(url);
        return `✅ Navigated to ${url}`;

      case 'click':
        await tools.click(target);
        return `✅ Clicked on ${target}`;

      case 'fill':
      case 'search':
        await tools.fill(target, value);
        return `✅ Filled ${target} with "${value}"`;

      case 'type':
        await tools.type(value);
        return `✅ Typed "${value}"`;

      case 'press':
        await tools.press(value || target);
        return `✅ Pressed ${value || target}`;

      case 'scroll':
        if (target === 'top') await tools.scrollToTop();
        else if (target === 'bottom') await tools.scrollToBottom();
        else await tools.scrollToElement(target);
        return `✅ Scrolled to ${target}`;

      case 'hover':
        await tools.hover(target);
        return `✅ Hovered over ${target}`;

      case 'wait':
        await tools.waitForSelector(target, 3000);
        return `✅ Waited for ${target}`;

      case 'assert':
      case 'verify':
        const hasText = await tools.hasText(target);
        if (!hasText) throw new Error(`Text "${target}" not found`);
        return `✅ Verified "${target}" is visible`;

      case 'screenshot':
        await tools.screenshot();
        return `✅ Screenshot taken`;

      case 'check':
        await tools.check(target);
        return `✅ Checked ${target}`;

      case 'uncheck':
        await tools.uncheck(target);
        return `✅ Unchecked ${target}`;

      case 'clear':
        await tools.clear(target);
        return `✅ Cleared ${target}`;

      default:
        throw new Error(`Unknown action: ${action}`);
    }
  }

  private async executeStep(step: ParsedStep): Promise<StepResult> {
    if (!this.page) {
      throw new Error('Page not initialized');
    }

    // If action is unknown, try to convert using LLM/fallback

    let actionStep = step;
    if (step.action === 'unknown') {
      console.log(`\n🔄 Converting unknown action: "${step.text}"`);
      const intent = await convertPlainEnglishToAction(step.text, this.page);
      console.log(`   Result: action=${intent.action}, confidence=${intent.confidence}`);
      
      if (intent.confidence > 0.3) {
        actionStep = convertActionIntentToParsedStep(intent, step.text);
        console.log(`✅ Using converted action: ${actionStep.action}`);
      } else {
        return {
          step: step.text,
          keyword: step.keyword,
          status: 'failed',
          message: `❌ Could not understand: "${step.text}" (confidence too low: ${intent.confidence})`,
        };
      }
    }

    try {
      switch (actionStep.action) {
        case 'navigate':
          let url = actionStep.value || '';
          // Add protocol if missing
          if (url && !url.startsWith('http')) {
            url = 'https://' + url;
          }
          console.log(`🌐 Navigating to: ${url}`);
          await this.page.goto(url, { waitUntil: 'load' });
          return {
            step: step.text,
            keyword: step.keyword,
            status: 'passed',
            message: `✅ Navigated to ${url}`
          };

        case 'click':
          try {
            const target = actionStep.target || '';
            
            // Try multiple strategies to find and click element
            try {
              // Strategy 1: getByText (most reliable for buttons/links)
              await this.page.getByText(target, { exact: false }).click();
              return {
                step: step.text,
                keyword: step.keyword,
                status: 'passed',
                message: `Clicked on ${target}`
              };
            } catch (e1) {
              try {
                // Strategy 2: getByLabel (for labeled elements)
                await this.page.getByLabel(target, { exact: false }).click();
                return {
                  step: step.text,
                  keyword: step.keyword,
                  status: 'passed',
                  message: `Clicked on ${target}`
                };
              } catch (e2) {
                try {
                  // Strategy 3: getByRole
                  await this.page.getByRole('button', { name: target }).click();
                  return {
                    step: step.text,
                    keyword: step.keyword,
                    status: 'passed',
                    message: `Clicked on ${target}`
                  };
                } catch (e3) {
                  return {
                    step: step.text,
                    keyword: step.keyword,
                    status: 'failed',
                    message: `Element "${target}" not found`
                  };
                }
              }
            }
          } catch (error) {
            return {
              step: step.text,
              keyword: step.keyword,
              status: 'error',
              error: String(error)
            };
          }

        case 'fill':
        case 'search':  // search is same as fill
          try {
            const target = actionStep.target || '';
            const value = actionStep.value || '';
            
            try {
              // Strategy 1: getByLabel
              await this.page.getByLabel(target).fill(value);
              return {
                step: step.text,
                keyword: step.keyword,
                status: 'passed',
                message: `Filled ${target} with "${value}"`
              };
            } catch (e1) {
              try {
                // Strategy 2: getByPlaceholder
                await this.page.getByPlaceholder(target).fill(value);
                return {
                  step: step.text,
                  keyword: step.keyword,
                  status: 'passed',
                  message: `Filled ${target} with "${value}"`
                };
              } catch (e2) {
                try {
                  // Strategy 3: getByRole for searchbox
                  await this.page.getByRole('searchbox').fill(value);
                  return {
                    step: step.text,
                    keyword: step.keyword,
                    status: 'passed',
                    message: `Filled search field with "${value}"`
                  };
                } catch (e3) {
                  try {
                    // Strategy 4: Direct selector
                    await this.page.fill(`input[name="${target}"]`, value);
                    return {
                      step: step.text,
                      keyword: step.keyword,
                      status: 'passed',
                      message: `Filled ${target} with "${value}"`
                    };
                  } catch (e4) {
                    return {
                      step: step.text,
                      keyword: step.keyword,
                      status: 'failed',
                      message: `Input field "${target}" not found`
                    };
                  }
                }
              }
            }
          } catch (error) {
            return {
              step: step.text,
              keyword: step.keyword,
              status: 'error',
              error: String(error)
            };
          }

        case 'type':
          try {
            const target = actionStep.target || '';
            const value = actionStep.value || '';
            
            try {
              // Try to find and type in field
              await this.page.getByLabel(target).fill(value);
              return {
                step: step.text,
                keyword: step.keyword,
                status: 'passed',
                message: `Typed "${value}" in ${target}`
              };
            } catch (e1) {
              try {
                await this.page.fill(`input[name="${target}"]`, value);
                return {
                  step: step.text,
                  keyword: step.keyword,
                  status: 'passed',
                  message: `Typed "${value}" in ${target}`
                };
              } catch (e2) {
                return {
                  step: step.text,
                  keyword: step.keyword,
                  status: 'failed',
                  message: `Element ${target} not found`
                };
              }
            }
          } catch (error) {
            return {
              step: step.text,
              keyword: step.keyword,
              status: 'error',
              error: String(error)
            };
          }

        case 'wait':
          try {
            const target = actionStep.target || '';
            
            // Guard: don't try to wait for empty selector
            if (!target || target.length === 0) {
              console.warn(`⚠️  Wait step has no target: "${step.text}"`);
              return {
                step: step.text,
                keyword: step.keyword,
                status: 'failed',
                message: `Wait step needs a target element (couldn't parse: "${step.text}")`
              };
            }
            
            try {
              // Try to wait for text
              await this.page.getByText(target, { exact: false }).first().waitFor();
              return {
                step: step.text,
                keyword: step.keyword,
                status: 'passed',
                message: `Waited for element containing "${target}"`
              };
            } catch (e1) {
              // Try to wait for selector (only if target is not empty)
              if (target && target.trim().length > 0) {
                await this.page.waitForSelector(target, { timeout: 5000 });
                return {
                  step: step.text,
                  keyword: step.keyword,
                  status: 'passed',
                  message: `Waited for ${target}`
                };
              } else {
                throw new Error(`Cannot wait for empty selector`);
              }
            }
          } catch (error) {
            return {
              step: step.text,
              keyword: step.keyword,
              status: 'failed',
              message: `Timeout waiting for ${actionStep.target}: ${error instanceof Error ? error.message : String(error)}`
            };
          }

        case 'assert':
          try {
            const content = await this.page.content();
            const pageText = await this.page.innerText('body');

            const found = content.includes(actionStep.target || '') || pageText.includes(actionStep.target || '');

            if (found) {
              return {
                step: step.text,
                keyword: step.keyword,
                status: 'passed',
                message: `✅ Assertion passed: found "${actionStep.target}"`
              };
            } else {
              return {
                step: step.text,
                keyword: step.keyword,
                status: 'failed',
                message: `❌ Assertion failed: "${actionStep.target}" not found`
              };
            }
          } catch (error) {
            return {
              step: step.text,
              keyword: step.keyword,
              status: 'error',
              error: String(error)
            };
          }

        case 'search':
          // Search is an alias for fill (usually for search inputs)
          try {
            const target = actionStep.target || 'search';
            const value = actionStep.value || '';
            
            try {
              await this.page.getByRole('searchbox').fill(value);
              console.log(`🔍 Searched for: ${value}`);
              return {
                step: step.text,
                keyword: step.keyword,
                status: 'passed',
                message: `✅ Searched for "${value}"`
              };
            } catch (e1) {
              try {
                await this.page.getByLabel(target).fill(value);
                return {
                  step: step.text,
                  keyword: step.keyword,
                  status: 'passed',
                  message: `✅ Searched for "${value}"`
                };
              } catch (e2) {
                return {
                  step: step.text,
                  keyword: step.keyword,
                  status: 'failed',
                  message: `❌ Search field not found`
                };
              }
            }
          } catch (error) {
            return {
              step: step.text,
              keyword: step.keyword,
              status: 'error',
              error: String(error)
            };
          }

        case 'press':
          try {
            const key = actionStep.value || 'Enter';
            console.log(`⌨️  Pressing key: ${key}`);
            await this.page.press('body', key);
            return {
              step: step.text,
              keyword: step.keyword,
              status: 'passed',
              message: `✅ Pressed ${key}`
            };
          } catch (error) {
            return {
              step: step.text,
              keyword: step.keyword,
              status: 'error',
              message: `❌ Failed to press key: ${String(error)}`
            };
          }

        default:
          return {
            step: step.text,
            keyword: step.keyword,
            status: 'failed',
            message: `❌ Unknown action: ${actionStep.action}`
          };
      }
    } catch (error) {
      return {
        step: step.text,
        keyword: step.keyword,
        status: 'error',
        error: String(error)
      };
    }
  }

  /**
   * Execute generated Playwright code with timeout and fallback
   * If it fails or times out, automatically falls back to traditional parsing (the "healer")
   */
  private async executeGeneratedCode(code: string, stepText: string): Promise<StepResult> {
    if (!this.page) {
      throw new Error('Page not initialized');
    }

    try {
      console.log(`⚙️  Executing generated code for: "${stepText}"`);
      
      // Clean up the code - remove markdown code blocks if present
      let cleanCode = code.trim();
      if (cleanCode.startsWith('```')) {
        const match = cleanCode.match(/```(?:javascript|typescript|js)?\s*([\s\S]*?)```/);
        if (match) cleanCode = match[1].trim();
      }

      // Extract the function body from the async (page) => { ... } format
      let functionBody = cleanCode;
      
      // If it's already wrapped in async (page) => { ... }, extract the body
      const asyncMatch = cleanCode.match(/async\s*\(\s*page\s*\)\s*=>\s*\{([\s\S]*)\}/);
      if (asyncMatch) {
        functionBody = asyncMatch[1];
      }

      // Execute with timeout (30 seconds max)
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Step execution timeout (30s)')), 30000)
      );

      try {
        // Create and execute the async function with page as parameter
        const asyncFn = new Function('page', `return (async (page) => { ${functionBody} })`);
        const fn = asyncFn(this.page);
        
        // Race between execution and timeout
        await Promise.race([fn(this.page), timeoutPromise]);

        console.log(`✅ Generated code executed successfully`);
        return {
          step: stepText,
          keyword: 'Generated',
          status: 'passed',
          message: `✅ Executed successfully`
        };
      } catch (error: any) {
        // Generated code failed - will trigger PlaywrightAgent fallback (never traditional parsing)
        console.log(`⚠️  Generated code failed/timed out: ${error.message}`);
        console.log(`🏥 Will use PlaywrightAgent for intelligent retry...`);
        
        // Return failed status to trigger agent-based fallback in executeStepWithDOM
        return {
          step: stepText,
          keyword: 'Generated',
          status: 'failed',
          message: `Generated code failed: ${error.message}`
        };
      }
    } catch (error) {
      console.error(`❌ Code execution error:`, error);
      return {
        step: stepText,
        keyword: 'Generated',
        status: 'error',
        error: `Execution failed: ${error instanceof Error ? error.message : String(error)}`
      };
    }
  }

  /**
   * Execute step with DOM-aware code generation (new approach)
   * Uses Groq LLM for ALL steps including navigation
   * PlaywrightAgent intelligently scans DOM for text elements and acts accordingly
   * NEVER uses traditional parsing - always intelligent/LLM-based
   */
  async executeStepWithDOM(step: ParsedStep, isFirstStep: boolean = false): Promise<{ result: StepResult; domSnapshot?: DOMSnapshot }> {
    if (!this.page) {
      throw new Error('Page not initialized');
    }

    // Use LLM for ALL step types including navigation
    console.log(`\n🤖 LLM-POWERED INTELLIGENT STEP: "${step.text}"`);
    
    // Wait for page to be ready before capturing DOM (especially after navigation)
    if (!isFirstStep) {
      await this.waitForPageReady();
    }
    
    // Capture current DOM (or initial page for first step)
    const domSnapshot = await this.captureDOMSnapshot();
    console.log(`📦 DOM captured with text elements, generating code via Groq LLM...`);

    // Generate Playwright code based on DOM + user step using LLM
    const { code, explanation } = await generatePlaywrightCode(step.text, domSnapshot);
    console.log(`📝 Code generation: ${explanation}`);

    if (!code || code.length < 5) {
      console.log(`⚠️  LLM code generation failed or insufficient, immediately using PlaywrightAgent (no traditional parsing)...`);
      const result = await this.executeStepWithAgent(step);
      return { result, domSnapshot };
    }

    // Execute the generated code with timeout (5 seconds - fast timeout for quick fallback)
    let result = await this.executeGeneratedCodeWithTimeout(code, step.text, 5000); // 5 second timeout
    
    // Store the generated code in the result if execution was successful
    if (result.status === 'passed') {
      result.playwrightCode = code;
      result.codeExplanation = explanation;
    }
    
    // If generated code failed or timed out, check for strict mode violations FIRST
    if (result.status === 'failed' || result.status === 'error') {
      const errorMsg = result.message || '';
      
      // QUICK FIX: Strict mode violation on click - use direct DOM click
      if (errorMsg.includes('strict mode violation') || errorMsg.includes('resolved to')) {
        console.log(`⚡ QUICK FIX: Strict mode violation detected, using direct DOM click...`);
        try {
          const tools = new PlaywrightTools(this.page!);
          
          // Extract target from step text (e.g., "click on 'Cameras'" -> get "Cameras")
          let target = step.target || '';
          if (!target && step.text) {
            // Try to extract quoted text
            const match = step.text.match(/['"](.*?)['"]/) || step.text.match(/on\s+(\S+)/);
            if (match) target = match[1];
          }
          
          if (target) {
            console.log(`🎯 Clicking: "${target}" using visibility-based selection...`);
            await tools.click(target);
            result = {
              step: step.text,
              keyword: step.keyword,
              status: 'passed',
              message: `✅ Clicked on "${target}" (strict mode recovery)`,
              playwrightCode: code,
              codeExplanation: explanation
            };
            return { result, domSnapshot };
          }
        } catch (quickFixError) {
          console.log(`❌ Quick fix failed, falling back to PlaywrightAgent...`);
        }
      }
      
      console.log(`🏥 LLM-GENERATED CODE FAILED: Activating PlaywrightAgent with DOM scanning...`);
      result = await this.executeStepWithAgent(step);
    }
    
    // After successful execution, capture updated DOM for next step
    if (result.status === 'passed') {
      // Wait for page to complete navigation and settle
      await this.waitForPageReady();
      const updatedDom = await this.captureDOMSnapshot();
      return { result, domSnapshot: updatedDom };
    }
    
    return { result, domSnapshot };
  }
  /**
   * Execute generated code with timeout protection
   */
  private async executeGeneratedCodeWithTimeout(code: string, stepText: string, timeoutMs: number): Promise<StepResult> {
    return Promise.race([
      this.executeGeneratedCode(code, stepText),
      new Promise<StepResult>((_, reject) =>
        setTimeout(() => reject(new Error(`Execution timeout after ${timeoutMs}ms`)), timeoutMs)
      )
    ]).catch(error => {
      console.log(`⏱️  Execution timeout or error: ${error.message}`);
      return {
        step: stepText,
        keyword: 'Generated',
        status: 'failed',
        message: `⏱️  ${error.message}`
      };
    });
  }

  /**
   * Fallback: Use PlaywrightAgent (intelligent healer) for step execution
   */
  private async executeStepWithAgent(step: ParsedStep): Promise<StepResult> {
    if (!this.page) {
      throw new Error('Page not initialized');
    }

    try {
      console.log(`🤖 Using PlaywrightAgent for: "${step.text}"`);
      const agent = new PlaywrightAgent(this.page);

      // Generate a plan for the step
      const plan = await agent.planSteps(step.text);
      console.log(`📋 Agent plan: ${plan.steps.length} steps`);

      // Execute the plan
      const execution = await agent.executePlan(plan);

      console.log(`✅ Agent successfully executed "${step.text}" in ${execution.attempts} attempts`);
      return {
        step: step.text,
        keyword: 'AgentHealer',
        status: 'passed',
        message: `✅ Executed via PlaywrightAgent (${execution.attempts} attempts)`
      };
    } catch (error) {
      console.log(`❌ Agent execution failed: ${error instanceof Error ? error.message : String(error)}`);
      // NEVER fallback to traditional parsing - always use intelligence
      // Return error but with detailed message for debugging
      console.log(`🔍 Attempting alternative LLM approach with text detection...`);
      
      // Try one more time with a simpler, more direct instruction focusing on text matching
      try {
        const pageText = await this.page?.evaluate(() => {
          // @ts-ignore - runs in browser context
          return document.body.innerText || '';
        });
        console.log(`📄 Page text available for analysis: ${(pageText || '').substring(0, 200)}...`);
      } catch (e) {
        console.log(`Could not extract page text: ${e}`);
      }
      
      return {
        step: step.text,
        keyword: 'AgentHealer',
        status: 'error',
        error: `PlaywrightAgent intelligent execution failed: ${error instanceof Error ? error.message : String(error)}`
      };
    }
  }
}
