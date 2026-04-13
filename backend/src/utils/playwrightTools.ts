import { Page, Browser, BrowserContext, Locator } from 'playwright';

/**
 * Comprehensive Playwright tools wrapper
 * Exposes 80+ Playwright methods for LLM to use
 */
export class PlaywrightTools {
  constructor(private page: Page) {}

  /**
   * Find all matching elements and score them by visibility + text match
   * Prioritizes elements that are most visible on screen
   */
  private async findClosestMatches(targetText: string): Promise<Array<{ selector: string; score: number; reason: string }>> {
    try {
      const candidates = await this.page.evaluate((text: string) => {
        const matches: any[] = [];
        
        // @ts-ignore - runs in browser context
        const allElements = Array.from(document.querySelectorAll('*'));
        // @ts-ignore - browser context only
        const viewportHeight = window.innerHeight;
        // @ts-ignore - browser context only
        const viewportWidth = window.innerWidth;
        
        // @ts-ignore - runs in browser context
        for (const el of allElements) {
          // Skip hidden elements early
          // @ts-ignore - browser context only
          const style = window.getComputedStyle(el as any);
          if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
            continue;
          }
          
          const textContent = ((el as any).textContent || '').trim();
          const directText = Array.from((el as any).childNodes)
            .filter((node: any) => node.nodeType === 3)
            .map((node: any) => (node.textContent || '').trim())
            .join(' ')
            .trim();
          
          // Trim search text for clean comparison
          const searchText = text.trim().toLowerCase();
          
          // Scoring: text match quality
          let score = 0;
          let reason = '';
          
          // 1. Exact text match (highest priority)
          if (textContent.toLowerCase() === searchText) {
            score += 100;
            reason = 'Exact text match';
          }
          // 2. Direct child text match
          else if (directText.toLowerCase() === searchText) {
            score += 95;
            reason = 'Direct child text match';
          }
          // 3. Starts with match
          else if (textContent.toLowerCase().startsWith(searchText)) {
            score += 80;
            reason = 'Starts with match';
          }
          // 4. Contains full text
          else if (textContent.toLowerCase().includes(searchText)) {
            score += 60;
            reason = 'Contains match';
          }
          // 5. Partial word match
          else if (searchText.split(' ').some(word => textContent.toLowerCase().includes(word))) {
            score += 40;
            reason = 'Partial word match';
          }
          
          if (score === 0) continue;
          
          // Element type bonus
          const tag = (el as any).tagName.toLowerCase();
          if (['button', 'a', 'input', 'select'].includes(tag)) {
            score += 20;
            reason += ` [${tag}]`;
          }
          
          // VISIBILITY SCORING: Calculate how much of element is visible on screen
          const rect = (el as any).getBoundingClientRect?.();
          if (rect && rect.width > 0 && rect.height > 0) {
            // Calculate visibility percentage
            const visibleTop = Math.max(0, Math.min(rect.top, viewportHeight));
            const visibleBottom = Math.max(0, Math.min(rect.bottom, viewportHeight));
            const visibleLeft = Math.max(0, Math.min(rect.left, viewportWidth));
            const visibleRight = Math.max(0, Math.min(rect.right, viewportWidth));
            
            const visibleHeight = Math.max(0, visibleBottom - visibleTop);
            const visibleWidth = Math.max(0, visibleRight - visibleLeft);
            const elementArea = rect.width * rect.height;
            const visibleArea = visibleWidth * visibleHeight;
            const visibilityPercent = (visibleArea / elementArea) * 100;
            
            // Fully visible on screen = huge bonus
            if (visibilityPercent >= 90) {
              score += 50;
              reason += ' [fully-visible]';
            }
            // Mostly visible
            else if (visibilityPercent >= 50) {
              score += 30;
              reason += ' [mostly-visible]';
            }
            // Partially visible
            else if (visibilityPercent > 0) {
              score += 10;
              reason += ' [partially-visible]';
            }
            
            // In viewport bonus
            if (rect.top >= 0 && rect.top < viewportHeight) {
              score += 15;
              reason += ' [in-view]';
            }
          }
          
          // Build selector
          let selector = '';
          if ((el as any).id) {
            selector = `#${(el as any).id}`;
          } else if ((el as any).className) {
            const classes = (el as any).className.split(' ').filter((c: string) => c && !c.startsWith('ng-'));
            if (classes.length > 0) {
              selector = `.${classes.join('.')}`;
            }
          } else {
            selector = tag;
          }
          
          if (selector) {
            matches.push({ selector, score, reason, tag });
          }
        }
        
        // Sort by score descending, return top candidates
        return matches.sort((a: any, b: any) => b.score - a.score).slice(0, 5);
      }, targetText);

      return candidates;
    } catch (error) {
      console.warn('Failed to find closest matches:', error);
      return [];
    }
  }

  /**
   * Click with intelligent closest-match selection (like GitHub Copilot Playwright MCP)
   * Tries strategies, then finds and clicks the closest/best matching element
   */
  async click(selector: string, options?: any) {
    let lastError: any;
    
    // Strategy 1: Try Playwright locators in order of specificity
    const strategies = [
      () => this.page.getByText(selector, { exact: false }).click(options),
      () => this.page.getByRole('button', { name: selector }).click(options),
      () => this.page.getByPlaceholder(selector).click(options),
      () => this.page.getByLabel(selector).click(options),
      () => this.page.click(selector, options),
    ];

    for (const strategy of strategies) {
      try {
        await strategy();
        console.log(`✅ Clicked on "${selector}" using standard strategy`);
        return;
      } catch (error) {
        const errorMsg = (error instanceof Error) ? error.message : String(error);
        
        // Handle strict mode violation: multiple elements matched - IMMEDIATE RECOVERY
        if (errorMsg.includes('strict mode violation') || errorMsg.includes('resolved to')) {
          console.log(`⚠️  Strict mode: ${errorMsg.split('\n')[0]}`);
          console.log(`🎯 Finding most visible element of "${selector}"...`);
          
          // Try to find and click most visible element
          const clicked = await this.clickMostVisible(selector, options);
          if (clicked) {
            return;
          }
        }
        
        lastError = error;
      }
    }

    // Strategy 2: Find closes match by intelligent DOM scanning
    console.log(`🔍 Standard strategies failed, finding closest match for "${selector}"...`);
    const candidates = await this.findClosestMatches(selector);
    
    if (candidates.length === 0) {
      throw new Error(`Could not find any matching elements for "${selector}"`);
    }

    // Try candidates in order of score
    for (const candidate of candidates) {
      try {
        console.log(`📍 Candidate: ${candidate.selector} (score: ${candidate.score}) - ${candidate.reason}`);
        await this.page.click(candidate.selector, options);
        console.log(`✅ Successfully clicked closest match: ${candidate.selector}`);
        return;
      } catch (error) {
        lastError = error;
        console.log(`   ❌ Failed with this candidate, trying next...`);
      }
    }

    // All strategies failed
    throw new Error(`Could not click on closest match for "${selector}". Last error: ${lastError?.message}`);
  }

  /**
   * Find and click the most visible element matching the text
   * Used when multiple elements match (strict mode violation)
   * Prioritizes: Exact match → Mostly visible → Direct child text
   */
  private async clickMostVisible(targetText: string, options?: any): Promise<boolean> {
    try {
      // Quick evaluation to find most visible element
      const result = await this.page.evaluate((text: string) => {
        // Normalize search text
        const searchText = (text || '').trim().toLowerCase();
        
        // @ts-ignore - browser context
        const allElements = Array.from(document.querySelectorAll('*'));
        
        // Filter and score elements
        const candidates = allElements
          .filter((el: any) => {
            // Get normalized text content
            const textContent = ((el.textContent || '').trim()).toLowerCase();
            const elementText = ((el.innerText || '').trim()).toLowerCase();
            
            // Check for exact match or inclusion
            return textContent === searchText || 
                   elementText === searchText ||
                   textContent.includes(searchText) || 
                   elementText.includes(searchText);
          })
          .map((el: any) => {
            // @ts-ignore - browser context
            const style = window.getComputedStyle(el);
            
            // Skip hidden elements
            if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
              return null;
            }

            // @ts-ignore - browser context
            const rect = el.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return null;

            // Get normalized text
            const textContent = ((el.textContent || '').trim()).toLowerCase();
            
            // Score calculation
            let score = 0;
            let visibility = 0;
            
            // @ts-ignore - browser context
            const viewHeight = window.innerHeight;
            // @ts-ignore - browser context
            const viewWidth = window.innerWidth;
            
            // Calculate visibility percentage
            const visibleTop = Math.max(0, Math.min(rect.top, viewHeight));
            const visibleBot = Math.max(0, Math.min(rect.bottom, viewHeight));
            const visibleLeft = Math.max(0, Math.min(rect.left, viewWidth));
            const visibleRight = Math.max(0, Math.min(rect.right, viewWidth));

            const visHeight = Math.max(0, visibleBot - visibleTop);
            const visWidth = Math.max(0, visibleRight - visibleLeft);
            visibility = (visHeight * visWidth) / (rect.width * rect.height);
            
            // EXACT MATCH = GUARANTEED TO WIN (highest priority)
            if (textContent === searchText) {
              score += 10000;  // Overwhelming score for exact match
            } else {
              // For non-exact matches, visibility matters
              // Visibility contributes up to 500 points only for non-exact matches
              score += visibility * 500;
              
              // Bonus for being in viewport
              if (rect.top >= 0 && rect.top < viewHeight) {
                score += 50;
              }
            }
            
            // Bonus for clickable elements
            const tag = el.tagName.toLowerCase();
            if (['a', 'button', 'input', 'select'].includes(tag)) {
              score += 30;
            }
            
            return { element: el, score, visibility, textContent };
          })
          .filter((c: any) => c !== null)
          .sort((a: any, b: any) => b.score - a.score);

        if (candidates.length === 0) return null;

        const best = candidates[0];
        if (best) {
          console.log(`✅ Exact match priority: clicking "${best.textContent}" (score: ${best.score}, visibility: ${(best.visibility * 100).toFixed(1)}%)`);
          
          // @ts-ignore - click the element directly in browser context
          best.element.click();
          return true;
        }
        return null;
      }, targetText);

      if (result) {
        console.log(`✅ Successfully clicked most visible element matching "${targetText}"`);
        return true;
      }
    } catch (error) {
      console.log(`❌ Direct click failed: ${error}`);
    }

    return false;
  }
  
  // ========== Navigation ==========
  async goto(url: string) {
    return this.page.goto(url, { waitUntil: 'load' });
  }

  async goBack() {
    return this.page.goBack();
  }

  async goForward() {
    return this.page.goForward();
  }

  async reload() {
    return this.page.reload();
  }

  // ========== Clicking & Selection ==========
  async dblClick(selector: string, options?: any) {
    return this.page.dblclick(selector, options);
  }

  async clicks(times: number, selector: string, options?: any) {
    for (let i = 0; i < times; i++) {
      await this.click(selector, options);
    }
  }

  // ========== Text Input ==========
  /**
   * Fill with intelligent closest-match selection (like GitHub Copilot Playwright MCP)
   */
  async fill(selector: string, text: string) {
    let lastError: any;
    
    // Strategy 1: Try Playwright locators
    const strategies = [
      () => this.page.getByLabel(selector).fill(text),
      () => this.page.getByPlaceholder(selector).fill(text),
      () => this.page.getByRole('textbox', { name: selector }).fill(text),
      () => this.page.fill(selector, text),
    ];

    for (const strategy of strategies) {
      try {
        await strategy();
        console.log(`✅ Filled "${selector}" using standard strategy`);
        return;
      } catch (error) {
        lastError = error;
      }
    }

    // Strategy 2: Find closest match by intelligent DOM scanning
    console.log(`🔍 Standard strategies failed, finding closest match for fill "${selector}"...`);
    const candidates = await this.findClosestMatches(selector);
    
    if (candidates.length === 0) {
      throw new Error(`Could not find any matching elements to fill for "${selector}"`);
    }

    for (const candidate of candidates) {
      try {
        console.log(`📍 Candidate: ${candidate.selector} (score: ${candidate.score}) - ${candidate.reason}`);
        await this.page.fill(candidate.selector, text);
        console.log(`✅ Successfully filled closest match: ${candidate.selector}`);
        return;
      } catch (error) {
        lastError = error;
        console.log(`   ❌ Failed with this candidate, trying next...`);
      }
    }

    throw new Error(`Could not fill closest match for "${selector}". Last error: ${lastError?.message}`);
  }

  async type(text: string, options?: any) {
    return this.page.keyboard.type(text, options);
  }

  async clear(selector: string) {
    return this.page.fill(selector, '');
  }

  async selectOption(selector: string, value: string) {
    return this.page.selectOption(selector, value);
  }

  async check(selector: string) {
    return this.page.check(selector);
  }

  async uncheck(selector: string) {
    return this.page.uncheck(selector);
  }

  async isChecked(selector: string) {
    return this.page.isChecked(selector);
  }

  // ========== Keyboard & Mouse ==========
  async press(key: string) {
    return this.page.keyboard.press(key);
  }

  async typeSlowly(text: string, delay?: number) {
    return this.page.keyboard.type(text, { delay: delay || 50 });
  }

  async pressSequence(keys: string[]) {
    for (const key of keys) {
      await this.page.keyboard.press(key);
    }
  }

  async hover(selector: string, options?: any) {
    try {
      await this.page.getByText(selector, { exact: false }).hover(options);
    } catch {
      await this.page.hover(selector, options);
    }
  }

  async mouseMove(x: number, y: number) {
    return this.page.mouse.move(x, y);
  }

  async mouseDown() {
    return this.page.mouse.down();
  }

  async mouseUp() {
    return this.page.mouse.up();
  }

  async drag(fromSelector: string, toSelector: string) {
    const from = this.page.locator(fromSelector).first();
    const to = this.page.locator(toSelector).first();
    return from.dragTo(to);
  }

  // ========== Waiting & Conditions ==========
  async waitForSelector(selector: string, timeout?: number) {
    return this.page.waitForSelector(selector, { timeout: timeout || 3000 });
  }

  async waitForText(text: string, timeout?: number) {
    return this.page.getByText(text).waitFor({ timeout: timeout || 3000 });
  }

  async waitForNavigation(timeout?: number) {
    return this.page.waitForNavigation({ timeout: timeout || 3000 });
  }

  async waitForFunction(fn: string, timeout?: number) {
    return this.page.waitForFunction(fn, undefined, { timeout: timeout || 3000 });
  }

  async waitForLoadState(state?: 'load' | 'domcontentloaded' | 'networkidle') {
    return this.page.waitForLoadState(state || 'load');
  }

  async delay(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // ========== Text & Content Extraction ==========
  async getText(selector: string) {
    try {
      return await this.page.getByText(selector).textContent();
    } catch {
      return await this.page.textContent(selector);
    }
  }

  async getInnerText(selector: string) {
    return this.page.innerText(selector);
  }

  async getPageText() {
    return this.page.innerText('body');
  }

  async getInputValue(selector: string) {
    return this.page.inputValue(selector);
  }

  async getContent() {
    return this.page.content();
  }

  async getHTML(selector: string) {
    return this.page.innerHTML(selector);
  }

  // ========== Verification & Assertions ==========
  async isVisible(selector: string) {
    try {
      return await this.page.isVisible(selector);
    } catch {
      return false;
    }
  }

  async isHidden(selector: string) {
    return this.page.isHidden(selector);
  }

  async isEnabled(selector: string) {
    return this.page.isEnabled(selector);
  }

  async isDisabled(selector: string) {
    return this.page.isDisabled(selector);
  }

  async hasText(text: string) {
    const pageText = await this.getPageText();
    return pageText.includes(text);
  }

  async textMatches(pattern: string) {
    const text = await this.getPageText();
    return new RegExp(pattern, 'i').test(text);
  }

  async countElements(selector: string) {
    return this.page.locator(selector).count();
  }

  async elementExists(selector: string) {
    try {
      return (await this.page.locator(selector).count()) > 0;
    } catch {
      return false;
    }
  }

  // ========== Screenshots & Recordings ==========
  async screenshot(path?: string) {
    return this.page.screenshot({ path, fullPage: true });
  }

  async screenshotElement(selector: string) {
    return this.page.locator(selector).screenshot();
  }

  async waitAndScreenshot(timeout?: number, path?: string) {
    // Wait for navigation to complete
    try {
      await this.page.waitForLoadState('networkidle', { timeout: timeout || 10000 });
    } catch (error) {
      console.log(`⏱️  Load timeout or page already loaded, proceeding with screenshot...`);
    }
    
    // Small delay to ensure DOM is fully rendered
    await this.page.waitForTimeout(500);
    
    // Take screenshot
    const screenshot = await this.page.screenshot({ path, fullPage: true });
    
    console.log(`📸 Screenshot taken after navigation complete`);
    return screenshot;
  }

  async getDOMSnapshot(maxElements?: number) {
    const snapshot = await this.page.evaluate((max: number) => {
      // @ts-ignore - browser context
      const elements = Array.from(document.querySelectorAll('*')).slice(0, max || 1000);
      
      return {
        timestamp: new Date().toISOString(),
        // @ts-ignore - browser context
        url: window.location.href,
        // @ts-ignore - browser context
        title: document.title,
        elementCount: elements.length,
        elements: elements.map(el => ({
          tag: (el as any).tagName.toLowerCase(),
          text: ((el as any).textContent || '').substring(0, 100).trim(),
          classes: (el as any).className,
          id: (el as any).id,
          visible: (el as any).offsetHeight > 0
        }))
      };
    }, maxElements || 1000);
    
    return snapshot;
  }

  async pdf(path?: string) {
    return this.page.pdf({ path, format: 'A4' });
  }

  // ========== Page State & Properties ==========
  async getURL() {
    return this.page.url();
  }

  async getTitle() {
    return this.page.title();
  }

  async getMetaContent(name: string) {
    return this.page.locator(`meta[name="${name}"]`).getAttribute('content');
  }

  async isOnPage(url: string) {
    return this.page.url().includes(url);
  }

  async getCurrentPath() {
    const url = this.page.url();
    return new URL(url).pathname;
  }

  // ========== Forms ==========
  async submitForm(selector?: string) {
    if (selector) {
      return this.page.locator(selector).evaluate((form: any) => form.submit());
    }
    return this.page.evaluate(() => {
      // @ts-ignore
      const form = document.querySelector('form') as any;
      if (form) form.submit();
    });
  }

  async fillForm(fields: Record<string, string>) {
    for (const [selector, value] of Object.entries(fields)) {
      await this.fill(selector, value);
    }
  }

  // ========== Scrolling ==========
  async scroll(x: number, y: number) {
    // @ts-ignore
    return this.page.evaluate(({ x, y }) => window.scrollTo(x, y), { x, y });
  }

  async scrollToElement(selector: string) {
    return this.page.locator(selector).scrollIntoViewIfNeeded();
  }

  async scrollToTop() {
    // @ts-ignore
    return this.page.evaluate(() => window.scrollTo(0, 0));
  }

  async scrollToBottom() {
    // @ts-ignore
    return this.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  }

  // ========== Dropdown/Select Handling ==========
  async selectByValue(selector: string, value: string) {
    return this.page.selectOption(selector, value);
  }

  async selectByLabel(selector: string, label: string) {
    return this.page.selectOption(selector, { label });
  }

  async getSelectOptions(selector: string) {
    return this.page.locator(`${selector} option`).evaluateAll((nodes: any) =>
      nodes.map((n: any) => ({ value: n.value, text: n.textContent }))
    );
  }

  // ========== Table Operations ==========
  async getTableData(selector: string) {
    return this.page.locator(selector).evaluate((table: any) => {
      const rows = table.querySelectorAll('tr');
      return Array.from(rows).map((row: any) => {
        const cells = row.querySelectorAll('td, th');
        return Array.from(cells).map((cell: any) => cell.textContent);
      });
    });
  }

  async findTableRow(columnIndex: number, value: string) {
    return this.page.locator(`table tr`).filter({
      hasText: value
    });
  }

  // ========== List/Search Operations ==========
  async searchList(searchTerm: string, itemSelector: string) {
    return this.page.locator(itemSelector).filter({ hasText: searchTerm }).count();
  }

  async getListItems(listSelector: string) {
    return this.page.locator(listSelector).evaluateAll((items: any) =>
      items.map((item: any) => item.textContent)
    );
  }

  // ========== Dialog Handling ==========
  async handleAlert(action: 'accept' | 'dismiss', text?: string) {
    this.page.once('dialog', dialog => {
      if (action === 'accept') dialog.accept(text);
      else dialog.dismiss();
    });
  }

  async expectAlert() {
    return new Promise(resolve => {
      this.page.once('dialog', dialog => {
        resolve(dialog.message());
        dialog.dismiss();
      });
    });
  }

  // ========== Network & Page Events ==========
  async waitForResponse(urlPattern: string, timeout?: number) {
    return this.page.waitForResponse(
      response => response.url().includes(urlPattern),
      { timeout: timeout || 5000 }
    );
  }

  async waitForRequest(urlPattern: string, timeout?: number) {
    return this.page.waitForRequest(
      request => request.url().includes(urlPattern),
      { timeout: timeout || 5000 }
    );
  }

  async getResponseUrl(urlPattern: string) {
    const response = await this.waitForResponse(urlPattern, 3000).catch(() => null);
    return response?.url() || null;
  }

  // ========== Local Storage & Cookies ==========
  async setLocalStorage(key: string, value: string) {
    return this.page.evaluate(({ key, value }) => {
      // @ts-ignore
      localStorage.setItem(key, value);
    }, { key, value });
  }

  async getLocalStorage(key: string) {
    return this.page.evaluate((key) => {
      // @ts-ignore
      return localStorage.getItem(key);
    }, key);
  }

  async clearLocalStorage() {
    return this.page.evaluate(() => {
      // @ts-ignore
      localStorage.clear();
    });
  }

  async getCookies() {
    return this.page.context().cookies();
  }

  async setCookie(name: string, value: string) {
    return this.page.context().addCookies([{
      name,
      value,
      url: this.page.url()
    }]);
  }

  // ========== Debugging & Analysis ==========
  async getAllText() {
    return this.getPageText();
  }

  async getAllLinks() {
    return this.page.locator('a').evaluateAll((links: any) =>
      links.map((link: any) => ({ text: link.textContent, href: link.href }))
    );
  }

  async getAllButtons() {
    return this.page.locator('button').evaluateAll((buttons: any) =>
      buttons.map((btn: any) => btn.textContent)
    );
  }

  async getAllInputs() {
    return this.page.locator('input').evaluateAll((inputs: any) =>
      inputs.map((inp: any) => ({ type: inp.type, placeholder: inp.placeholder, name: inp.name }))
    );
  }

  async getPageStructure() {
    return this.page.evaluate(() => {
      // @ts-ignore
      const buttons = document.querySelectorAll('button').length;
      // @ts-ignore
      const links = document.querySelectorAll('a').length;
      // @ts-ignore
      const inputs = document.querySelectorAll('input').length;
      // @ts-ignore
      const forms = document.querySelectorAll('form').length;
      // @ts-ignore
      const headings = document.querySelectorAll('h1, h2, h3, h4, h5, h6').length;
      return { buttons, links, inputs, forms, headings };
    });
  }

  // ========== Focus & Blur ==========
  async focus(selector: string) {
    return this.page.focus(selector);
  }

  async blur(selector: string) {
    return this.page.locator(selector).evaluate((el: any) => el.blur());
  }

  // ========== Advanced Wait Strategies ==========
  async waitForCondition(condition: () => Promise<boolean>, timeout = 5000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (await condition()) return true;
      await this.delay(100);
    }
    throw new Error('Condition timeout');
  }

  async waitForAnyElement(...selectors: string[]) {
    for (const selector of selectors) {
      try {
        await this.waitForSelector(selector, 1000);
        return selector;
      } catch {
        continue;
      }
    }
    throw new Error(`None of the selectors found: ${selectors.join(', ')}`);
  }

  // ========== FILE UPLOAD TOOLS ==========
  async uploadFile(selector: string, filePath: string) {
    return this.page.locator(selector).setInputFiles(filePath);
  }

  async uploadMultipleFiles(selector: string, filePaths: string[]) {
    return this.page.locator(selector).setInputFiles(filePaths);
  }

  // ========== XPATH SUPPORT ==========
  async clickByXPath(xpath: string) {
    const element = this.page.locator(`xpath=${xpath}`);
    await element.click();
  }

  async fillByXPath(xpath: string, text: string) {
    const element = this.page.locator(`xpath=${xpath}`);
    await element.fill(text);
  }

  async getByXPath(xpath: string) {
    return this.page.locator(`xpath=${xpath}`).textContent();
  }

  async waitForXPath(xpath: string, timeout?: number) {
    const element = this.page.locator(`xpath=${xpath}`);
    await element.waitFor({ timeout: timeout || 5000 });
  }

  // ========== FRAME SWITCHING ==========
  async switchToFrame(frameSelector: string) {
    const frameHandle = await this.page.$(frameSelector);
    if (!frameHandle) throw new Error(`Frame not found: ${frameSelector}`);
    
    const frame = await frameHandle.contentFrame();
    if (!frame) throw new Error(`Could not get frame content: ${frameSelector}`);
    
    return frame;
  }

  async switchToDefaultFrame() {
    return this.page;
  }

  async getFrames() {
    return this.page.frames();
  }

  async getFrameCount() {
    return this.page.frames().length;
  }

  // ========== NETWORK INTERCEPTION ==========
  async interceptRequests(urlPattern: string, callback: (request: any) => void) {
    await this.page.route(urlPattern, route => {
      callback(route.request());
      route.continue();
    });
  }

  async blockRequests(urlPattern: string) {
    await this.page.route(urlPattern, route => route.abort());
  }

  async getNetworkRequests() {
    const requests: any[] = [];
    this.page.on('request', request => requests.push({
      url: request.url(),
      method: request.method(),
      headers: request.headers()
    }));
    return requests;
  }

  // ========== ENHANCED COOKIES MANAGEMENT ==========
  async getCookie(name: string) {
    const cookies = await this.page.context().cookies();
    return cookies.find(c => c.name === name) || null;
  }

  async setCookies(cookies: any[]) {
    return this.page.context().addCookies(cookies);
  }

  async deleteCookies(names?: string[]) {
    const allCookies = await this.page.context().cookies();
    const cookiesToDelete = names 
      ? allCookies.filter(c => names.includes(c.name))
      : allCookies;
    
    await this.page.context().clearCookies();
  }

  async clearAllCookies() {
    await this.page.context().clearCookies();
  }

  // ========== SESSION STORAGE ==========
  async getSessionStorage() {
    return this.page.evaluate(() => {
      // @ts-ignore - browser context
      const items: any = {};
      // @ts-ignore - browser context
      for (let i = 0; i < sessionStorage.length; i++) {
        // @ts-ignore - browser context
        const key = sessionStorage.key(i);
        // @ts-ignore - browser context
        items[key] = sessionStorage.getItem(key);
      }
      return items;
    });
  }

  async setSessionStorage(key: string, value: string) {
    return this.page.evaluate(({ key, value }) => {
      // @ts-ignore - browser context
      (sessionStorage as any).setItem(key, value);
    }, { key, value });
  }

  async deleteSessionStorage(key: string) {
    return this.page.evaluate((k: string) => {
      // @ts-ignore - browser context
      (sessionStorage as any).removeItem(k);
    }, key);
  }

  async clearSessionStorage() {
    return this.page.evaluate(() => {
      // @ts-ignore - browser context
      (sessionStorage as any).clear();
    });
  }

  // ========== ACCESSIBILITY FEATURES ==========
  async getAriaLabel(selector: string) {
    return this.page.locator(selector).getAttribute('aria-label');
  }

  async getRole(selector: string) {
    return this.page.locator(selector).getAttribute('role');
  }

  async getAccessibilityTree() {
    return this.page.evaluate(() => {
      // @ts-ignore - browser context
      const snapshot: any[] = [];
      const walk = (el: any, depth = 0) => {
        if (depth > 10) return;
        
        const item: any = {
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role') || 'generic',
          ariaLabel: el.getAttribute('aria-label'),
          visible: el.offsetHeight > 0
        };
        
        if (el.textContent && el.textContent.trim().length < 100) {
          item.text = el.textContent.trim();
        }
        
        snapshot.push(item);
        
        for (const child of el.children) {
          walk(child, depth + 1);
        }
      };
      
      // @ts-ignore - browser context
      walk(document.documentElement);
      return snapshot;
    });
  }

  // ========== KEYBOARD SHORTCUTS EXTENDED ==========
  async sendShortcut(shortcut: string) {
    const keys = shortcut.split('+').map(k => k.trim());
    
    const modifiers = [];
    let key = keys[keys.length - 1];
    
    for (let i = 0; i < keys.length - 1; i++) {
      const modifier = keys[i].toLowerCase();
      if (modifier === 'ctrl' || modifier === 'control') modifiers.push('Control');
      else if (modifier === 'shift') modifiers.push('Shift');
      else if (modifier === 'alt') modifiers.push('Alt');
      else if (modifier === 'meta' || modifier === 'cmd') modifiers.push('Meta');
    }
    
    for (const modifier of modifiers) {
      await this.page.keyboard.down(modifier);
    }
    
    await this.page.press('body', key);
    
    for (const modifier of modifiers.reverse()) {
      await this.page.keyboard.up(modifier);
    }
  }

  async pressCtrlA() {
    await this.sendShortcut('Ctrl+A');
  }

  async pressCtrlC() {
    await this.sendShortcut('Ctrl+C');
  }

  async pressCtrlV() {
    await this.sendShortcut('Ctrl+V');
  }

  async pressCtrlZ() {
    await this.sendShortcut('Ctrl+Z');
  }

  async pressEscape() {
    await this.page.keyboard.press('Escape');
  }

  async pressEnter() {
    await this.page.keyboard.press('Enter');
  }

  async pressTab() {
    await this.page.keyboard.press('Tab');
  }

  // ========== ADVANCED INTERACTIONS ==========
  async tripleClick(selector: string) {
    await this.page.locator(selector).click({ clickCount: 3 });
  }

  async rightClick(selector: string) {
    await this.page.locator(selector).click({ button: 'right' });
  }

  async doubleClick(selector: string) {
    await this.page.locator(selector).click({ clickCount: 2 });
  }

  async focusElement(selector: string) {
    await this.page.locator(selector).focus();
  }

  // ========== PERFORMANCE METRICS ==========
  async getPageMetrics() {
    return this.page.evaluate(() => ({
      // @ts-ignore - browser context
      navigationStart: (performance as any).timing.navigationStart,
      // @ts-ignore - browser context
      loadEventEnd: (performance as any).timing.loadEventEnd,
      // @ts-ignore - browser context
      domContentLoadedEventEnd: (performance as any).timing.domContentLoadedEventEnd
    }));
  }

  async getPageLoadTime() {
    const metrics = await this.getPageMetrics();
    // @ts-ignore - variable exists
    return metrics.loadEventEnd - metrics.navigationStart;
  }

  async getResourceTiming() {
    return this.page.evaluate(() => {
      // @ts-ignore - browser context
      return (performance as any).getEntriesByType('resource').map((r: any) => ({
        name: r.name,
        duration: r.duration,
        startTime: r.startTime
      }));
    });
  }

  // ========== UTILITY HELPERS ==========
  async retry(fn: () => Promise<any>, maxAttempts: number = 3, delayMs: number = 200) {
    let lastError;
    
    for (let i = 0; i < maxAttempts; i++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error;
        if (i < maxAttempts - 1) {
          await new Promise(resolve => setTimeout(resolve, delayMs));
        }
      }
    }
    
    throw lastError;
  }

  async waitUntil(condition: () => Promise<boolean>, timeoutMs: number = 10000) {
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeoutMs) {
      if (await condition()) {
        return true;
      }
      
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    
    throw new Error(`Condition not met within ${timeoutMs}ms`);
  }

  async benchmark(fn: () => Promise<any>, label: string = 'Operation') {
    const start = Date.now();
    const result = await fn();
    const duration = Date.now() - start;
    
    console.log(`⏱️  [${label}] completed in ${duration}ms`);
    
    return { result, duration };
  }

  async getConsoleMessages(level?: string) {
    const messages: any[] = [];
    this.page.on('console', msg => {
      if (!level || msg.type() === level) {
        messages.push({
          type: msg.type(),
          text: msg.text()
        });
      }
    });
    return messages;
  }

  async waitForConsoleMessage(text: string, timeout?: number) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Console message timeout: ${text}`)), timeout || 5000);
      
      this.page.on('console', msg => {
        if (msg.text().includes(text)) {
          clearTimeout(timer);
          resolve(msg.text());
        }
      });
    });
  }
}

export default PlaywrightTools;
