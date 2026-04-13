# BDD Test Executor with Playwright

A full-stack application that executes BDD (Behavior-Driven Development) test scenarios using Playwright in headful mode. Write your tests in Gherkin format, and the system will automatically execute them by opening a browser and performing the specified actions.

## Project Structure

```
.
├── frontend/                 # React TypeScript frontend
│   ├── src/
│   │   ├── components/      # React components
│   │   ├── App.tsx          # Main app component
│   │   └── index.tsx        # Entry point
│   └── package.json
├── backend/                 # Node.js Express backend
│   ├── src/
│   │   ├── utils/
│   │   │   ├── bddParser.ts      # Gherkin format parser
│   │   │   └── playwrightExecutor.ts # Test executor
│   │   └── server.ts        # Express server
│   └── package.json
└── README.md
```

## Features

- **BDD Format Support**: Write tests in Gherkin format (Feature, Scenario, Given/When/Then)
- **Headful Browser Testing**: Tests run with visible browser window
- **Playwright Integration**: Direct Playwright integration without external MCP server needed
- **Real-time Feedback**: See test results immediately with detailed step information
- **Backend Health Check**: Automatic monitoring of backend connection status
- **Comprehensive Error Handling**: Detailed error messages for failed steps

## Supported BDD Actions

The system recognizes and executes the following actions in BDD steps:

- **navigate**: Navigate to a URL
  ```
  Given navigate to https://example.com
  ```

- **click**: Click on an element
  ```
  When click on Login button
  ```

- **fill**: Fill an input field
  ```
  And fill email input with user@example.com
  ```

- **type**: Type text into an element
  ```
  And type password in password field
  ```

- **wait**: Wait for an element to appear
  ```
  Then wait for Dashboard heading
  ```

- **assert**: Assert that text is visible
  ```
  And assert should see Welcome message
  ```

## Getting Started

### Prerequisites

- Node.js (v16 or higher)
- npm or yarn

### Installation

1. **Install Backend Dependencies**
   ```bash
   cd backend
   npm install
   ```

2. **Install Frontend Dependencies**
   ```bash
   cd frontend
   npm install
   ```

### Running the Application

#### Option 1: Using npm scripts

1. **Start Backend Server** (in `backend/` directory):
   ```bash
   npm run dev
   ```
   The backend will run on `http://localhost:3001`

2. **In another terminal, Start Frontend** (in `frontend/` directory):
   ```bash
   npm start
   ```
   The frontend will open on `http://localhost:3000`

#### Option 2: Build for Production

**Backend:**
```bash
cd backend
npm run build
npm start
```

**Frontend:**
```bash
cd frontend
npm run build
npm run start
```

## Usage Example

1. Open the frontend at `http://localhost:3000`
2. Wait for the backend connection status to show "Connected"
3. Enter your BDD test case in the text area:

```gherkin
Feature: Test Example Website
  Scenario: Navigate and verify
    Given navigate to https://example.com
    When click on Contact us link
    Then wait for Contact form
    And assert should see Send button
```

4. Click "Execute Tests"
5. The browser will automatically open and perform the test steps
6. View results in the "Test Results" panel

## Example: Login Test

```gherkin
Feature: User Authentication
  Scenario: Successful login flow
    Given navigate to https://example.com/login
    When fill email input with test@example.com
    And fill password input with securePassword123
    And click on Sign In button
    Then wait for Dashboard heading
    And assert should see Welcome message
```

## API Endpoints

### Backend API

- **GET** `/api/health` - Health check
  ```bash
  curl http://localhost:3001/api/health
  ```

- **POST** `/api/validate` - Validate BDD format
  ```bash
  curl -X POST http://localhost:3001/api/validate \
    -H "Content-Type: application/json" \
    -d '{"bdd": "Feature: Test..."}'
  ```

- **POST** `/api/parse` - Parse BDD content
  ```bash
  curl -X POST http://localhost:3001/api/parse \
    -H "Content-Type: application/json" \
    -d '{"bdd": "Feature: Test..."}'
  ```

- **POST** `/api/execute` - Execute BDD tests
  ```bash
  curl -X POST http://localhost:3001/api/execute \
    -H "Content-Type: application/json" \
    -d '{"bdd": "Feature: Test..."}'
  ```

## Test Results

Each test execution returns:
- Overall feature status (passed/failed/error)
- Summary with pass/fail/error counts
- Detailed results for each scenario
- Step-by-step execution results
- Execution duration in milliseconds
- Error messages for failed steps

## Troubleshooting

### Backend Connection Failed
- Ensure backend is running on port 3001
- Check that no firewall is blocking the connection
- Verify backend started successfully with "BDD Test Backend is running" message

### Test Execution Timeout
- Default timeout is 120 seconds
- Ensure the website is accessible and responsive
- Check browser console for JavaScript errors

### Element Not Found
- Verify element selectors are correct
- Use more specific selectors (id, class, aria-label)
- Check that the page has fully loaded before asserting

## Technologies Used

### Backend
- **Express.js**: Web server framework
- **Playwright**: Browser automation
- **TypeScript**: Type-safe development
- **Gherkin Parser**: BDD format parsing

### Frontend
- **React**: UI framework
- **TypeScript**: Type-safe development
- **Axios**: HTTP client
- **CSS3**: Styling with animations

## Configuration

### Environment Variables

**Frontend** (`.env` if needed):
```
REACT_APP_BACKEND_URL=http://localhost:3001
```

**Backend** (`.env` if needed):
```
PORT=3001
NODE_ENV=development
```

## Development

### Building Backend
```bash
cd backend
npm run build
```

### Building Frontend
```bash
cd frontend
npm run build
```

## Notes

- Tests run in **headful mode** (visible browser window) for better observation
- Each test execution opens a fresh browser context
- Browser viewport is set to 1280x720 by default
- Tests are executed sequentially (one scenario after another)

## Future Enhancements

- Support for multiple concurrent test execution
- Screenshots/video recording of test runs
- Integration with CI/CD pipelines
- Extended step definitions (scroll, hover, keyboard shortcuts)
- Test report export (HTML, JSON, PDF)
- Test scheduling and periodic execution
- Parallel test execution
- Custom step definitions

## License

ISC

## Support

For issues or questions, please refer to the component documentation or check the browser console for detailed error messages.
