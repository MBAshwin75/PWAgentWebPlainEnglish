# Project Structure

This document describes the complete structure and organization of the BDD Test Executor project.

## Root Directory

```
d:\AI\PW agent\
├── backend/                    # Backend Node.js Server
├── frontend/                   # Frontend React Application
├── .github/
│   ├── copilot-instructions.md # AI Assistant instructions
│   └── DEVELOPMENT.md          # Development guide
├── .gitignore                  # Git ignore rules
├── README.md                   # Main documentation
├── QUICKSTART.md              # Quick start guide
├── PROJECT_STRUCTURE.md       # This file
├── start-backend.bat          # Windows backend launcher
└── start-frontend.bat         # Windows frontend launcher
```

## Backend Structure (`/backend`)

```
backend/
├── src/
│   ├── server.ts                    # Express.js main server
│   └── utils/
│       ├── bddParser.ts             # Gherkin BDD parser
│       └── playwrightExecutor.ts    # Playwright test executor
├── dist/                            # Compiled JavaScript (created by build)
├── node_modules/                    # Dependencies
├── package.json                     # npm dependencies and scripts
├── tsconfig.json                    # TypeScript configuration
└── .env.example                     # Environment variables template
```

### Backend Key Files

#### `server.ts`
- Express.js REST API server
- Endpoints:
  - `GET /api/health` - Health check
  - `POST /api/validate` - Validate BDD format
  - `POST /api/parse` - Parse BDD to objects
  - `POST /api/execute` - Execute tests with Playwright

#### `bddParser.ts`
- Parses Gherkin BDD format
- Extracts `Feature`, `Scenario`, and steps
- Recognizes actions: navigate, click, fill, type, wait, assert
- Exports interfaces:
  - `ParsedStep` - Individual step structure
  - `ParsedScenario` - Scenario with steps
  - `ParsedFeature` - Feature with scenarios

#### `playwrightExecutor.ts`
- Launches Chromium browser in headful mode
- Executes parsed BDD steps
- Handles element actions (click, fill, type, etc.)
- Returns execution results and error details
- Classes:
  - `PlaywrightExecutor` - Main executor class

## Frontend Structure (`/frontend`)

```
frontend/
├── src/
│   ├── App.tsx                          # Main component
│   ├── App.css                          # App styling
│   ├── index.tsx                        # ReactDOM entry
│   ├── index.css                        # Global styles
│   └── components/
│       ├── BDDInput.tsx                 # BDD input form
│       ├── BDDInput.css                 # BDD input styles
│       ├── TestResults.tsx              # Results display
│       ├── TestResults.css              # Results styles
│       ├── StatusBar.tsx                # Backend status
│       └── StatusBar.css                # Status styles
├── public/
│   ├── index.html                       # HTML template
│   └── favicon.ico
├── node_modules/                        # Dependencies
├── build/                               # Production build (created by build)
├── package.json                         # npm dependencies and scripts
├── tsconfig.json                        # TypeScript configuration
└── .env.example                         # Environment variables template
```

### Frontend Key Components

#### `App.tsx`
- Main application component
- Manages state: BDD content, results, loading, errors
- Handles backend health checks
- Coordinates communication between components

#### `BDDInput.tsx`
- Textarea for BDD content input
- Sample BDD template button
- Clear button
- Execute and validation buttons
- Character counter

#### `TestResults.tsx`
- Displays test execution results
- Shows summary (passed/failed/error counts)
- Lists each scenario and its steps
- Shows step status with icons and messages
- Error details for failed steps

#### `StatusBar.tsx`
- Shows backend connection status (connected/disconnected)
- Displays backend URL
- Real-time connection monitoring

## Technologies & Dependencies

### Backend

```json
{
  "dependencies": {
    "express": "Express.js web framework",
    "cors": "Cross-Origin Resource Sharing middleware",
    "playwright": "Browser automation and testing"
  },
  "devDependencies": {
    "typescript": "TypeScript compiler",
    "ts-node": "Run TypeScript directly",
    "@types/*": "Type definitions"
  }
}
```

### Frontend

```json
{
  "dependencies": {
    "react": "UI library",
    "react-dom": "DOM rendering",
    "axios": "HTTP client library"
  },
  "devDependencies": {
    "react-scripts": "Create React App scripts",
    "typescript": "TypeScript compiler",
    "@types/*": "Type definitions"
  }
}
```

## Build Process

### Backend Build
```bash
cd backend
npm run build
# Output: dist/server.js, dist/utils/bddParser.js, dist/utils/playwrightExecutor.js
```

### Frontend Build
```bash
cd frontend
npm run build
# Output: build/ directory with minified React app
```

## Environment Variables

### Backend (.env)
```
PORT=3001
NODE_ENV=development
CORS_ORIGINS=http://localhost:3000
```

### Frontend (.env)
```
REACT_APP_BACKEND_URL=http://localhost:3001
```

## API Endpoints

### GET /api/health
```
Request: None
Response: { status: "ok", timestamp: "...", message: "..." }
```

### POST /api/validate
```
Request: { "bdd": "Feature: ...\nScenario: ..." }
Response: { valid: boolean, errors: string[] }
```

### POST /api/parse
```
Request: { "bdd": "Feature: ...\nScenario: ..." }
Response: { name: string, scenarios: [...], raw: string }
```

### POST /api/execute
```
Request: { "bdd": "Feature: ...\nScenario: ..." }
Response: {
  feature: string,
  summary: { total: n, passed: n, failed: n, errors: n },
  results: [...]
}
```

## Data Flow

```
1. User Input (BDD Text)
   ↓
2. Frontend (React UI)
   ↓
3. POST /api/execute
   ↓
4. Backend Express Server
   ↓
5. BDD Parser
   ├─ Parses Feature
   ├─ Parses Scenarios
   └─ Parses Steps
   ↓
6. Playwright Executor
   ├─ Launch Browser (headful)
   ├─ Execute Steps
   ├─ Navigate, Click, Fill, etc.
   └─ Collect Results
   ↓
7. Results Response
   ↓
8. Frontend Display
   ├─ Show Summary
   ├─ Show Each Scenario
   └─ Show Step Details
```

## File Organization Principles

### Backend
- `server.ts` - Only server setup and routes
- `utils/` - Business logic separated by concern
- `src/` - All TypeScript source files
- `dist/` - Generated JavaScript (not committed)

### Frontend
- `App.tsx` - State management and coordination
- `components/` - Reusable UI components
- `public/` - Static files
- `src/` - All TypeScript/JavaScript source files
- `build/` - Production build (not committed)

## npm Scripts

### Backend
```bash
npm install      # Install dependencies
npm run build    # Compile TypeScript
npm start        # Run built version
npm run dev      # Run with ts-node
```

### Frontend
```bash
npm install                  # Install dependencies
npm start                    # Start dev server
npm run build               # Create production build
npm test                    # Run tests
```

## Configuration Files

### TypeScript Config (Both)
- `target`: "ES2020" (Backend), "es5" (Frontend)
- `lib`: ES2020 (Backend), DOM (Frontend)
- `strict`: true (Both)
- `esModuleInterop`: true (Both)

### package.json
- Defines npm scripts
- Lists dependencies and devDependencies
- Sets version and metadata

### .gitignore
- Excludes node_modules/
- Excludes dist/ and build/
- Excludes .env files
- Excludes IDE files (.vscode, .idea)

## Startup Flow

### Backend
1. npm install (on first run)
2. TypeScript compiled to dist/
3. Express server starts on port 3001
4. Health check endpoint available

### Frontend
1. npm install --legacy-peer-deps (first run)
2. React dev server starts on port 3000
3. Connects to http://localhost:3001 backend
4. Displays connection status

## Build & Deployment

### Development
```bash
# Terminal 1: Backend
cd backend && npm run dev

# Terminal 2: Frontend
cd frontend && npm start
```

### Production
```bash
# Backend
cd backend
npm run build
npm start

# Frontend
cd frontend
npm run build
npm start  # With serve: serve -s build
```

## Extensibility

The project is designed to be easily extended:

### Add New Step Actions
- Modify `parseStep()` in `bddParser.ts`
- Add new case in `executeStep()` in `playwrightExecutor.ts`
- New steps will be recognized in BDD input

### Add New Frontend Features
- Create new component in `components/`
- Import and use in `App.tsx`
- Wire up API calls

### Add New API Endpoints
- Add route in `server.ts`
- Implement logic in `utils/` if needed
- Call from frontend

## Summary

This is a well-structured full-stack application with:
- Clear separation of concerns
- Backend API for test execution
- Frontend UI for test composition
- Playwright integration for browser automation
- BDD format support for readable tests
- TypeScript for type safety
- Express and React for web technologies
