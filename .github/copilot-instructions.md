# BDD Test Executor - Copilot Instructions

This is a full-stack BDD (Behavior-Driven Development) test execution platform built with:
- **Frontend**: React 18 + TypeScript
- **Backend**: Node.js Express + TypeScript + Playwright
- **Parser**: Gherkin format for BDD scenarios

## Project Overview

Users input BDD test cases in Gherkin format through a React UI. The system parses these scenarios and executes them using Playwright in headful mode, displaying real-time results.

## Key Components

### Backend (`backend/`)
- `src/server.ts` - Express.js REST API server
- `src/utils/bddParser.ts` - Parses Gherkin BDD format
- `src/utils/playwrightExecutor.ts` - Executes tests with Playwright

### Frontend (`frontend/`)
- `src/App.tsx` - Main application component
- `src/components/BDDInput.tsx` - BDD scenario input form
- `src/components/TestResults.tsx` - Test results display
- `src/components/StatusBar.tsx` - Backend connection status

## Supported BDD Keywords

- `Feature:` - Test suite name
- `Scenario:` - Individual test case
- `Given:` - Initial setup/state
- `When:` - Action to perform
- `Then:` - Expected outcome
- `And:` - Additional step
- `But:` - Negative condition

## Action Keywords

- `navigate to [URL]` - Opens URL in browser
- `click on [element]` - Clicks element by text/selector
- `fill [element] with [value]` - Fills input field
- `type [value] in [element]` - Types into element
- `wait for [element]` - Waits for element to appear
- `assert should see [text]` - Verifies text is visible

## Running the Project

1. **Backend**: 
   - `cd backend && npm install && npm run dev`
   - Runs on http://localhost:3001

2. **Frontend**: 
   - `cd frontend && npm install && npm start`
   - Opens on http://localhost:3000

## API Endpoints

- `GET /api/health` - Backend health check
- `POST /api/validate` - Validate BDD format
- `POST /api/parse` - Parse BDD content
- `POST /api/execute` - Execute BDD tests

## Testing Features

- Headful browser mode (visible window)
- Sequential scenario execution
- Detailed step-by-step results
- Error reporting and stack traces
- Automatic backend health monitoring
- Sample BDD template provided

## Next Steps for Enhancement

- Add screenshot/video capture
- Support for parameterized tests
- CI/CD pipeline integration
- Custom step definitions library
- Test report export (HTML, PDF, JSON)
- Parallel test execution
- Advanced selectors (XPath, CSS, ARIA)
