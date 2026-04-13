# BDD Test Executor - Development Setup

## Quick Start

### Terminal 1: Backend
```bash
cd backend
npm install
npm run dev
```

### Terminal 2: Frontend
```bash
cd frontend
npm install
npm start
```

## Project Endpoints

- Frontend: http://localhost:3000
- Backend API: http://localhost:3001
- Backend Health: http://localhost:3001/api/health

## BDD Format Example

```gherkin
Feature: Test Our Application
  Scenario: Complete user workflow
    Given navigate to https://example.com
    When click on Login button
    Then wait for email input
    And fill email input with user@test.com
    And fill password input with password123
    And click on Sign In button
    Then wait for Dashboard heading
    And assert should see Welcome
```

## Key Features

✓ Write tests in Gherkin format
✓ Playwright runs in headful mode (visible browser)
✓ No external MCP server needed
✓ Real-time test execution and results
✓ Detailed step-by-step reporting
✓ Backend health monitoring

## Supported Actions

- navigate to [URL]
- click on [element]
- fill [element] with [value]
- type [value] in [element]
- wait for [element]
- assert should see [text]

## Troubleshooting

1. **Backend won't start**: Check if port 3001 is available
2. **Frontend can't connect**: Ensure backend is running first
3. **Tests not executing**: Verify BDD format with "Validate" endpoint
4. **Browser won't open**: Check Playwright installation

## Additional Commands

### Backend
- `npm run build` - Build TypeScript
- `npm start` - Run compiled version
- `npm run dev` - Run with ts-node (dev mode)

### Frontend
- `npm start` - Start dev server
- `npm run build` - Build for production
- `npm test` - Run tests

## Technology Stack

- **Frontend**: React 18 + TypeScript + CSS3
- **Backend**: Express.js + TypeScript + Playwright
- **Parser**: Gherkin format parser
- **HTTP**: Axios (frontend) + Express (backend)

## Architecture

```
User Input (BDD)
       ↓
Frontend React UI
       ↓
             POST /api/execute
             ↓
Backend Express Server
       ↓
BDD Parser (Gherkin)
       ↓
Playwright Executor
       ↓
Browser (Headful Mode)
       ↓
Test Results
       ↓
Frontend Results Display
```

## File Structure

```
project/
├── backend/
│   ├── src/
│   │   ├── server.ts         # Express app
│   │   └── utils/
│   │       ├── bddParser.ts      # Parse Gherkin
│   │       └── playwrightExecutor.ts # Run tests
│   ├── tsconfig.json
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.tsx           # Main component
│   │   ├── components/
│   │   │   ├── BDDInput.tsx     # Input form
│   │   │   ├── TestResults.tsx  # Results display
│   │   │   └── StatusBar.tsx    # Status indicator
│   │   └── index.tsx         # Entry point
│   ├── public/
│   │   └── index.html
│   ├── tsconfig.json
│   └── package.json
└── README.md
```
