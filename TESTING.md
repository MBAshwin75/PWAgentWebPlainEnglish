# Testing Guide - BDD Test Executor

This guide demonstrates how to write and test BDD scenarios using the BDD Test Executor.

## Table of Contents

1. [Basic Skills](#basic-skills)
2. [Simple Examples](#simple-examples)
3. [Real-World Examples](#real-world-examples)
4. [Advanced Patterns](#advanced-patterns)
5. [Common Issues & Solutions](#common-issues--solutions)

## Basic Skills

### Understanding BDD Structure

Every BDD test follows this format:

```gherkin
Feature: <One line describing what feature you're testing>
  Scenario: <One line describing what this specific test does>
    Given <Initial state or setup>
    When <Action or behavior>
    Then <Expected result>
```

### Key Points

- **Feature**: Use once at the top (test suite name)
- **Scenario**: Can have multiple scenarios per feature
- **Given**: Sets up the test environment
- **When**: Performs an action
- **Then**: Verifies the result
- **And/But**: Additional steps (act like Given/When/Then based on position)

## Simple Examples

### Example 1: Simple Navigation

```gherkin
Feature: Website Navigation
  Scenario: User can visit the home page
    Given navigate to https://example.com
    Then assert should see Example Domain
```

**What happens:**
1. Browser opens
2. Navigates to example.com
3. Checks if "Example Domain" text is visible

### Example 2: Waiting for Elements

```gherkin
Feature: Dynamic Content Loading
  Scenario: Content loads after navigation
    Given navigate to https://example.com
    Then wait for h1 element
    And assert should see Example Domain
```

**What happens:**
1. Navigates to site
2. Waits up to 5 seconds for h1 tag
3. Asserts text appears

### Example 3: Basic Interaction

```gherkin
Feature: Button Clicking
  Scenario: User clicks a button
    Given navigate to https://example.com/buttons
    When click on Click Me button
    Then assert should see Button Clicked
```

**What happens:**
1. Navigates to page
2. Finds "Click Me" button
3. Clicks it
4. Verifies success message

## Real-World Examples

### Example 1: GitHub Search

```gherkin
Feature: GitHub Repository Search
  Scenario: Search for a popular repository
    Given navigate to https://github.com
    Then wait for search input
    And fill search input with awesome
    And click on Search repositories button
    Then wait for results container
    And assert should see awesome
```

### Example 2: Amazon Product Search

```gherkin
Feature: E-commerce Product Search
  Scenario: Find a product on Amazon
    Given navigate to https://amazon.com
    Then wait for search box
    And fill search box with javascript books
    And wait for 2 seconds
    And click on search button
    Then assert should see Book results
    And assert should see Customers also viewed
```

### Example 3: Social Media Feed

```gherkin
Feature: Social Media Navigation
  Scenario: User navigates to profile
    Given navigate to https://twitter.com/home
    Then wait for navigation menu
    And click on Profile link
    Then wait for profile header
    And assert should see Tweets
    And assert should see Following
```

### Example 4: Form Submission

```gherkin
Feature: Newsletter Signup
  Scenario: Subscribe to newsletter
    Given navigate to https://example.com/newsletter
    Then wait for email input
    And fill email input with subscriber@example.com
    And fill name input with John Doe
    And click on Subscribe button
    Then wait for success message
    And assert should see Thank you for subscribing
```

### Example 5: Multi-Step Workflow

```gherkin
Feature: User Account Management
  Scenario: Complete user registration
    Given navigate to https://example.com/register
    Then wait for registration form
    And fill username input with testuser123
    And fill email input with test@example.com
    And fill password input with SecurePass123!
    And fill confirm password input with SecurePass123!
    And click on I agree to terms checkbox
    And click on Register button
    Then wait for success page
    And assert should see Account created successfully
    And assert should see Welcome testuser123
```

## Advanced Patterns

### Pattern 1: Wait Before Assert

Always wait for elements before asserting them:

```gherkin
Feature: Async Data Loading
  Scenario: Data loads and displays correctly
    Given navigate to https://api.example.com/data
    When click on Load Data button
    Then wait for loading spinner     # Wait for it to appear
    And wait for results table        # Wait for actual data
    And assert should see 100 results # Now assert safely
```

### Pattern 2: Multiple Scenarios

Test multiple behaviors in one feature:

```gherkin
Feature: User Authentication
  Scenario: Valid login succeeds
    Given navigate to https://example.com/login
    When fill username input with valid@user.com
    And fill password input with password123
    And click on Login button
    Then wait for dashboard
    And assert should see Welcome back

  Scenario: Invalid login fails
    Given navigate to https://example.com/login
    When fill username input with invalid@user.com
    And fill password input with wrongpassword
    And click on Login button
    Then wait for error message
    And assert should see Invalid credentials
```

### Pattern 3: Sequential Actions

Chain multiple actions:

```gherkin
Feature: Shopping Cart
  Scenario: Add multiple items to cart
    Given navigate to https://shop.example.com
    When click on Product 1
    Then wait for product detail
    And click on Add to Cart button
    And click on Continue Shopping link
    When click on Product 2
    And click on Add to Cart button
    And click on Go to Cart link
    Then wait for cart page
    And assert should see 2 items in cart
```

### Pattern 4: Form Filling

Comprehensive form handling:

```gherkin
Feature: Checkout Process
  Scenario: Complete purchase
    Given navigate to https://shop.example.com/checkout
    Then wait for checkout form
    And fill first name input with John
    And fill last name input with Doe
    And fill street input with 123 Main St
    And fill city input with New York
    And fill state input with NY
    And fill zip input with 10001
    And fill email input with john@example.com
    And click on Continue to Payment button
    Then wait for payment form
    And assert should see Card Details
```

## Common Issues & Solutions

### Issue 1: "Element not found"

**Problem:** Step fails because element selector doesn't work

**Solution:** Try different selector formats:

```gherkin
# Try exact text matching
When click on Submit button

# Try class or id if text doesn't work
When click on form-submit-btn

# Wait first, then click
Then wait for submit button
When click on submit button
```

### Issue 2: "Timeout waiting for element"

**Problem:** Element takes too long to appear

**Solution:** Use wait before action:

```gherkin
# Add wait step
Then wait for search results
And wait for loading to complete

# Verify with assert after
And assert should see results heading
```

### Issue 3: "Assertion failed: text not found"

**Problem:** Expected text isn't visible

**Solution:** Check exact text and timing:

```gherkin
# Make sure you waited
When click on search button
Then wait for results page       # Add this
And assert should see Results heading  # Then assert

# Use exact text from page
And assert should see "Found 5 results"  # Not "Found"
```

### Issue 4: Dynamic Content Issues

**Problem:** Content loads dynamically via JavaScript

**Solution:** Always wait before asserting:

```gherkin
Feature: Dynamic Page
  Scenario: Verify async loaded content
    Given navigate to https://example.com/dynamic
    When click on Load More button
    Then wait for new content     # Wait for JS to render
    And wait for 2 seconds        # Extra wait if needed
    And assert should see loaded content
```

## BDD Best Practices

### ✅ DO

```gherkin
# Clear scenario names
Scenario: User can reset forgotten password

# Specific assertions
Then assert should see Reset email sent

# Wait before interactions
Then wait for form
When fill email input with user@example.com

# Logical grouping
Then wait for success message
And assert should see Thank you
```

### ❌ DON'T

```gherkin
# Vague scenario names
Scenario: Test stuff

# No waits
When click on button
Then assert should see result

# Unclear assertions
And assert should see something

# Action after action without verification
When click on link
And click on button
And click on submit
```

## Testing Workflow

### Step 1: Plan Your Test
Before writing, think about:
- What should happen?
- What are the steps?
- How do you verify it worked?

### Step 2: Write the BDD
```gherkin
Feature: What you're testing
  Scenario: Specific behavior
    Given initial state
    When action
    Then result
```

### Step 3: Run the Test
1. Open http://localhost:3000
2. Paste your BDD
3. Click "Execute Tests"
4. Watch browser automation
5. Check results

### Step 4: Debug if Failed
- Look at which step failed
- Check error message
- Modify selectors or add waits
- Run again

### Step 5: Refine & Repeat

## Selector Guide

### Text-Based Selection
```gherkin
When click on Login button        # Finds button with "Login" text
When click on Sign Up link         # Finds link with "Sign Up" text
When click on Submit               # Finds element with "Submit" text
```

### Input Selection
```gherkin
And fill email input with test@example.com
And fill password field with secret123
And fill first name textbox with John
```

### Wait for Elements
```gherkin
Then wait for success message      # Text content
And wait for loading spinner       # Element exists
And wait for submit button         # Any element type
```

### Assertions
```gherkin
And assert should see Welcome      # Text on page
And assert should see Congratulations
And assert should see Log out link # Link text
```

## Performance Tips

✨ **Optimize Your Tests:**

1. **Minimize waits** - Only wait for needed elements
2. **Use exact text** - Specific assertions fail faster
3. **Chain actions** - Reduce page loads
4. **Logical order** - Test happy path first

```gherkin
# Bad: Lots of unnecessary waits
Feature: Test
  Scenario: Actions
    Given navigate to site
    When wait for page
    And wait for page to fully load
    And wait for JavaScript to execute
    And click on button
    Then wait for new page
    And wait for loading spinner
    And assert should see content

# Good: Only necessary waits
Feature: Test
  Scenario: Actions
    Given navigate to https://example.com
    When click on button
    Then wait for results
    And assert should see content
```

## Real Testing Session

### What You Do:
1. Start both servers
2. Open http://localhost:3000
3. Type BDD content
4. Click "Execute Tests"

### What Happens:
1. Browser opens automatically
2. Each step executes
3. You see the automation happening
4. Results appear below

### Example Session:
```gherkin
Feature: Quick Test
  Scenario: Check example.com
    Given navigate to https://example.com
    Then wait for h1
    And assert should see Example Domain
```

Results:
```
✓ Passed - Scenario: Check example.com
  ✓ Given navigate to https://example.com
  ✓ Then wait for h1
  ✓ And assert should see Example Domain
Execution time: 2,543ms
```

## Next Steps

1. Start with simple navigation tests
2. Add interactive tests (clicks, fills)
3. Practice waiting and assertions
4. Build complex workflows
5. Share test results with team

---

**Happy Testing! 🚀**
