# Quick Start Guide - BDD Test Executor

## Overview

This project allows you to write test cases in **Gherkin BDD format** and execute them automatically using **Playwright** in headful mode (visible browser window).

**No external MCP server needed** - Playwright is downloaded and integrated locally!

## What You'll Have

- 🎨 **Frontend**: React UI to enter BDD test cases
- 🔧 **Backend**: Node.js server that parses and executes tests
- 🎭 **Playwright**: Automated browser testing in headful mode
- 📊 **Real-time Results**: See test execution results with detailed status

## One-Command Setup

### Windows

**Terminal 1 - Backend:**
```bash
start-backend.bat
```

**Terminal 2 - Frontend:**
```bash
start-frontend.bat
```

### macOS/Linux

**Terminal 1 - Backend:**
```bash
cd backend && npm install && npm run dev
```

**Terminal 2 - Frontend:**
```bash
cd frontend && npm install --legacy-peer-deps && npm start
```

## The Application Opens

1. Frontend opens on: **http://localhost:3000**
2. Backend runs on: **http://localhost:3001**
3. Look for "Backend: Connected" at the top of the page

## Your First Test

Copy this into the BDD input box and click "Execute Tests":

```gherkin
Feature: Test Example Website
  Scenario: Navigate and verify
    Given navigate to https://example.com
    When wait for h1
    Then assert should see Example Domain
```

The browser will:
1. Open automatically
2. Navigate to example.com
3. Wait for the h1 tag
4. Verify the text "Example Domain" appears
5. Show results in the Results panel

## BDD Format Basics

```gherkin
Feature: Feature Name
  Scenario: What you're testing
    Given initial state or setup
    When action to perform
    Then expected result
    And additional verification
```

## Available Actions

| Action | Example | What it does |
|--------|---------|------------|
| **navigate** | `navigate to https://example.com` | Open URL in browser |
| **click** | `click on Submit button` | Click element by text or selector |
| **fill** | `fill email field with user@test.com` | Type into input field |
| **type** | `type password in password field` | Type into focused element |
| **wait** | `wait for results panel` | Wait for element to appear |
| **assert** | `assert should see Success message` | Verify text is visible |

## Project Files

```
.
├── backend/
│   ├── src/
│   │   ├── server.ts                 # Express app
│   │   └── utils/
│   │       ├── bddParser.ts          # Parse BDD format
│   │       └── playwrightExecutor.ts # Run tests
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── src/
│   │   ├── App.tsx
│   │   ├── components/
│   │   │   ├── BDDInput.tsx
│   │   │   ├── TestResults.tsx
│   │   │   └── StatusBar.tsx
│   │   └── index.tsx
│   ├── public/
│   ├── package.json
│   └── tsconfig.json
├── README.md                  # Full documentation
├── DEVELOPMENT.md            # Development notes
└── start-backend.bat         # Quick start script
└── start-frontend.bat        # Quick start script
```

## Troubleshooting

### Backend won't start
- Make sure port 3001 is not in use
- Check Node.js is installed: `node -v`
- Try: `cd backend && npm install && npm run dev`

### Frontend won't connect
- Wait 5-10 seconds for backend to start
- Check backend is running in another terminal
- Look for "Backend: Connected" indicator at the top

### Tests not executing
- Verify BDD format: Feature, Scenario, Given/When/Then
- Use a real website URL: https://example.com
- Check browser console for JavaScript errors

### Element not found errors
- Try more specific selectors (id, class, aria-label)
- Wait for element to load: `wait for loading spinner`
- Then: `assert should see element text`

## API Reference

### Health Check
```bash
curl http://localhost:3001/api/health
```

### Execute Tests
```bash
curl -X POST http://localhost:3001/api/execute \
  -H "Content-Type: application/json" \
  -d '{
    "bdd": "Feature: Test\n  Scenario: Example\n    Given navigate to https://example.com"
  }'
```

## Sample BDD Files

### Example 1: Google Search
```gherkin
Feature: Google Search
  Scenario: Search for a term
    Given navigate to https://google.com
    Then wait for search input
    And fill search input with hello world
    And click on Google Search button
    Then wait for results container
    And assert should see Results
```

### Example 2: Login Test
```gherkin
Feature: User Login
  Scenario: Successful authentication
    Given navigate to https://example.com/login
    When fill username input with user@test.com
    And fill password input with password123
    And click on Login button
    Then wait for dashboard heading
    And assert should see Welcome
```

### Example 3: Form Submission
```gherkin
Feature: Contact Form
  Scenario: Submit contact information
    Given navigate to https://example.com/contact
    When fill name input with John Doe
    And fill email input with john@example.com
    And fill message textarea with Test message
    And click on Submit button
    Then wait for success message
    And assert should see Thank you
```

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18 + TypeScript |
| Backend | Express.js + TypeScript |
| Testing | Playwright (headful mode) |
| Parsing | Custom Gherkin parser |
| HTTP | Axios (client) + Express (server) |

## Next Steps

1. ✅ Start both services
2. ✅ Write your first test
3. ✅ Click "Execute Tests"
4. ✅ Watch browser automation
5. ✅ View detailed results
6. ✅ Modify test and run again

## Need Help?

- Check [README.md](README.md) for detailed documentation
- Review [DEVELOPMENT.md](.github/DEVELOPMENT.md) for dev setup
- Look at browser console (F12) for error details
- Verify website is accessible before writing tests

## Key Features

✨ **No external configuration needed** - Everything runs locally
🎭 **Headful browser** - See exactly what the test is doing
⚡ **Instant feedback** - Results appear immediately after execution
📝 **BDD format** - Readable, maintainable test syntax
🔄 **Sequential execution** - Tests run one after another
🎯 **Detailed reporting** - See each step's status and errors

---

**Ready to test? Run `start-backend.bat` and `start-frontend.bat` (Windows) or use npm commands (Mac/Linux)!**
