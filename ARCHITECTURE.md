# System Architecture & Technical Design

## Table of Contents
1. [Overview](#overview)
2. [Data Flow](#data-flow)
3. [Decision Logic](#decision-logic)
4. [Date Calculation Algorithms](#date-calculation-algorithms)
5. [Edge Case Handling](#edge-case-handling)
6. [Security Architecture](#security-architecture)
7. [Error Handling Strategy](#error-handling-strategy)
8. [Performance Considerations](#performance-considerations)

---

## Overview

### Architecture Pattern
**Event-Driven Serverless Architecture**

The system follows a time-triggered event pattern where:
- Google Apps Script acts as the orchestration layer
- Google Sheets serves as the data persistence layer
- Slack serves as the notification layer

```
┌─────────────────────────────────────────────────────────────┐
│                    TIME-BASED TRIGGER                        │
│                   (Daily at 8:00 AM)                         │
└────────────┬────────────────────────────┬───────────────────┘
             │                            │
             ▼                            ▼
┌────────────────────────┐  ┌─────────────────────────────┐
│ checkPayrollTriggers() │  │  checkReturnTriggers()      │
└────────────┬───────────┘  └─────────────┬───────────────┘
             │                            │
             ▼                            ▼
┌────────────────────────────────────────────────────────────┐
│              READ: Google Sheets Data Layer                 │
│  SpreadsheetApp.getActiveSpreadsheet().getSheetByName()    │
└────────────┬───────────────────────────────────────────────┘
             │
             ▼
┌────────────────────────────────────────────────────────────┐
│                  FILTER: Active Employees                   │
│        WHERE Leave Status == "Active" (case-insensitive)    │
└────────────┬───────────────────────────────────────────────┘
             │
             ▼
┌────────────────────────────────────────────────────────────┐
│                 EVALUATE: Business Logic                    │
│  - Check payroll reminder dates                            │
│  - Check "DO NOT PAY" status                               │
│  - Check return dates (7 days ahead)                       │
└────────────┬───────────────────────────────────────────────┘
             │
             ▼
┌────────────────────────────────────────────────────────────┐
│                 BUILD: Slack Message Payload                │
│  - Format employee lists                                    │
│  - Add action items                                         │
│  - Set priority indicators (⚠️ vs 🚨)                      │
└────────────┬───────────────────────────────────────────────┘
             │
             ▼
┌────────────────────────────────────────────────────────────┐
│              SEND: HTTP POST to Slack Webhook               │
│  UrlFetchApp.fetch(SLACK_WEBHOOK_URL, payload)             │
└────────────────────────────────────────────────────────────┘
```

---

## Data Flow

### Input: Google Sheets Schema

```
┌──────────────┬──────────────┬─────────────┬────────────────┬──────────────┬──────────────────┐
│ Employee     │ Leave        │ Leave Start │ Expected       │ Daily Top-Up │ Current Pay      │
│ Name         │ Status       │ Date        │ Return Date    │ Amount       │ Status           │
│ (Column A)   │ (Column B)   │ (Column C)  │ (Column D)     │ (Column E)   │ (Column F)       │
├──────────────┼──────────────┼─────────────┼────────────────┼──────────────┼──────────────────┤
│ Sarah        │ Active       │ 2025-06-15  │ 2025-12-15     │ 120          │ OK               │
│ Johnson      │              │             │                │              │                  │
├──────────────┼──────────────┼─────────────┼────────────────┼──────────────┼──────────────────┤
│ Marcus Chen  │ Active       │ 2025-08-01  │ 2026-02-01     │ 95           │ DO NOT PAY       │
├──────────────┼──────────────┼─────────────┼────────────────┼──────────────┼──────────────────┤
│ Emily        │ Pending      │ 2025-12-20  │ 2026-06-20     │ 110          │ Not Started      │
│ Rodriguez    │              │             │                │              │                  │
└──────────────┴──────────────┴─────────────┴────────────────┴──────────────┴──────────────────┘
```

**Data Type Expectations:**
- **Employee Name**: String (any characters)
- **Leave Status**: String (values: "Active", "Pending", "Completed")
- **Leave Start Date**: Date object or valid date string
- **Expected Return Date**: Date object or valid date string
- **Daily Top-Up Amount**: Number (currency, no $ symbol needed)
- **Current Pay Status**: String (calculated formula or manual entry)

### Processing Pipeline

```
┌─────────────────┐
│ Raw Sheet Data  │  getDataRange().getValues()
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Filter Headers  │  allData.slice(1)  // Skip row 1
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Filter Active   │  WHERE row[COLUMNS.LEAVE_STATUS].toLowerCase() === 'active'
└────────┬────────┘
         │
         ├─────────────────┐
         │                 │
         ▼                 ▼
┌────────────────┐  ┌─────────────────┐
│ Payroll Check  │  │ Return Check    │
└────────┬───────┘  └─────────┬───────┘
         │                    │
         ▼                    ▼
   [Slack Alert]        [Slack Alert]
```

---

## Decision Logic

### 1. Payroll Reminder Logic

**Trigger Condition:**
```javascript
const isPayrollReminderDay = (currentDay, lastDayOfMonth) => {
  const daysUntil15th = 15 - currentDay;
  const daysUntilLastDay = lastDayOfMonth - currentDay;

  return (daysUntil15th === 3) || (daysUntilLastDay === 3);
}
```

**Example Scenarios:**

| Today's Date | Last Day of Month | Days Until 15th | Days Until Last | Trigger? | Why |
|--------------|-------------------|-----------------|-----------------|----------|-----|
| Dec 12       | Dec 31           | 3               | 19              | **YES**  | 3 days before 15th |
| Dec 28       | Dec 31           | -13             | 3               | **YES**  | 3 days before last day |
| Feb 12       | Feb 28           | 3               | 16              | **YES**  | 3 days before 15th |
| Feb 25       | Feb 28           | -10             | 3               | **YES**  | 3 days before last day (short month) |
| Nov 10       | Nov 30           | 5               | 20              | NO       | Not 3 days before either date |

**Alert Composition:**
```javascript
// Builds a list of all active employees
employeeList = activeEmployees.map(employee => {
  return `• ${employee.name} - $${employee.topUpAmount}/day`;
});

// Sends consolidated alert
message = `⚠️ PAYROLL REMINDER: [Date]
Payroll runs in 3 days. Verify top-ups for:
${employeeList}`;
```

---

### 2. "DO NOT PAY" Alert Logic

**Trigger Condition:**
```javascript
const hasDoNotPayStatus = (employee) => {
  const payStatus = employee[COLUMNS.CURRENT_PAY_STATUS];
  return payStatus &&
         payStatus.toString()
                  .trim()
                  .toUpperCase()
                  .includes('DO NOT PAY');
}
```

**Why This Check?**
- **Case-insensitive**: Handles "DO NOT PAY", "do not pay", "Do Not Pay"
- **Substring match**: Catches variations like "DO NOT PAY - Limit Exceeded"
- **Null-safe**: Returns false if column is empty

**Alert Priority: CRITICAL (🚨)**
This is the highest-priority alert because it prevents compliance violations.

**Alert Composition:**
```javascript
message = `🚨 CRITICAL ALERT: DO NOT PAY STATUS DETECTED

The following employees are in an UNPAID period:
${employeeList}

⛔ ACTION REQUIRED: Do NOT process top-up payments.`;
```

---

### 3. Return Date Reminder Logic

**Trigger Condition:**
```javascript
const isReturningInSevenDays = (returnDate, today) => {
  const targetDate = new Date(today);
  targetDate.setDate(today.getDate() + 7);

  return isSameDate(returnDate, targetDate);
}

const isSameDate = (date1, date2) => {
  return date1.getFullYear() === date2.getFullYear() &&
         date1.getMonth() === date2.getMonth() &&
         date1.getDate() === date2.getDate();
}
```

**Example Scenarios:**

| Today | Expected Return Date | Days Until Return | Trigger? |
|-------|---------------------|-------------------|----------|
| Dec 5 | Dec 12             | 7                 | **YES**  |
| Dec 5 | Dec 11             | 6                 | NO       |
| Dec 5 | Dec 13             | 8                 | NO       |
| Dec 5 | Dec 12 15:30       | 7 (ignores time)  | **YES**  |

**Alert Composition:**
```javascript
message = `📅 RETURN TO WORK REMINDER: ${returnDate}

The following employees return in 7 days:
${employeeList}

✅ ACTION REQUIRED:
1. Confirm return with employee
2. Prepare to reactivate full salary
3. Update tracker if leave extended`;
```

---

## Date Calculation Algorithms

### Challenge: Month-End Edge Cases

**Problem:** Different months have different last days:
- January, March, May, July, August, October, December: 31 days
- April, June, September, November: 30 days
- February: 28 days (29 in leap years)

**Solution:** Dynamic last-day calculation

```javascript
// Get the last day of current month
const lastDayOfMonth = new Date(year, month + 1, 0).getDate();

// Explanation:
// - month + 1: Go to next month
// - day 0: Go back one day (to last day of current month)
// - .getDate(): Extract the day number
```

**Examples:**
```javascript
// December 2025
new Date(2025, 12, 0).getDate() → 31  ✅

// February 2025 (not a leap year)
new Date(2025, 2, 0).getDate()  → 28  ✅

// February 2024 (leap year)
new Date(2024, 2, 0).getDate()  → 29  ✅

// April 2025
new Date(2025, 4, 0).getDate()  → 30  ✅
```

### Cross-Month Boundaries

**Scenario:** What if the reminder day falls in the previous month?

**Example:**
- Payroll runs on March 15
- 3-day reminder should be March 12
- But what if we're checking on March 11?

**Solution:** The algorithm naturally handles this because it calculates days *forward* from today:

```javascript
// March 11, 2025
const daysUntil15th = 15 - 11 = 4  // Not 3, so no alert

// March 12, 2025
const daysUntil15th = 15 - 12 = 3  // Exactly 3, trigger alert ✅
```

---

## Edge Case Handling

### 1. Empty or Missing Data

**Scenario:** Employee has no Expected Return Date

**Code:**
```javascript
const returnDate = row[COLUMNS.EXPECTED_RETURN_DATE];
if (!returnDate) {
  return false; // Skip this employee
}
```

**Result:** No error, employee simply excluded from return date checks.

---

### 2. Text Instead of Dates

**Scenario:** User enters "TBD" in Expected Return Date

**Code:**
```javascript
const returnDateObj = returnDate instanceof Date
  ? returnDate
  : new Date(returnDate);

// If "TBD" is passed to new Date(), it returns "Invalid Date"
// isSameDate() will return false (no error thrown)
```

**Result:** Gracefully ignored, logged in execution logs.

---

### 3. Case Variations in Status

**Scenario:** User enters "ACTIVE" instead of "Active"

**Code:**
```javascript
const status = row[COLUMNS.LEAVE_STATUS];
return status && status.toString().trim().toLowerCase() === 'active';
```

**Handled Cases:**
- "Active" ✅
- "ACTIVE" ✅
- "active" ✅
- " Active " (with spaces) ✅
- "pending" ❌ (correctly excluded)

---

### 4. Leap Year February

**Scenario:** Feb 28, 2024 (leap year) - checking for payroll on Feb 29

**Code:**
```javascript
const lastDayOfMonth = new Date(2024, 2, 0).getDate(); // Returns 29
const daysUntilLastDay = 29 - 26 = 3; // Feb 26 triggers alert ✅
```

**Non-Leap Year:**
```javascript
const lastDayOfMonth = new Date(2025, 2, 0).getDate(); // Returns 28
const daysUntilLastDay = 28 - 25 = 3; // Feb 25 triggers alert ✅
```

---

### 5. Timezone Considerations

**Issue:** Google Apps Script uses the timezone set in the script's project settings.

**Best Practice:**
```javascript
// Check timezone in Apps Script:
// File → Project Settings → General Settings → Time zone

// Verify current date/time:
function checkTimezone() {
  Logger.log(new Date().toString());
  Logger.log(Utilities.formatDate(new Date(),
    Session.getScriptTimeZone(),
    "yyyy-MM-dd HH:mm:ss z"));
}
```

**Recommendation:** Set script timezone to match your organization's primary location.

---

## Security Architecture

### 1. Authentication & Authorization

```
┌────────────────────────────────────────────────────────┐
│              Google Workspace OAuth 2.0                 │
├────────────────────────────────────────────────────────┤
│  User installs script → Requests permissions:          │
│  ✓ Read/write access to Google Sheets                 │
│  ✓ Network access (UrlFetchApp)                       │
│                                                         │
│  Script runs with permissions of installing user       │
└────────────────────────────────────────────────────────┘
```

**Security Benefits:**
- No password storage required
- Revocable permissions (can be removed in Google Account settings)
- Audit trail in Google Workspace logs

---

### 2. Secrets Management

**Webhook URL Protection:**

```javascript
// ❌ INSECURE: Hard-coded in public repository
const SLACK_WEBHOOK_URL = 'https://hooks.slack.com/services/T00/B00/XXX';

// ✅ SECURE: Use Apps Script Properties Service
function getWebhookURL() {
  const props = PropertiesService.getScriptProperties();
  return props.getProperty('SLACK_WEBHOOK_URL');
}
```

**Current Implementation:**
- URL stored in script constant (acceptable for internal tools)
- Access restricted to authorized Google Workspace users

**Recommended for Production:**
- Store webhook URL in Script Properties
- Rotate webhook URL quarterly
- Monitor Slack audit logs for unauthorized posts

---

### 3. Data Access Control

**Sheet-Level Security:**
```
┌─────────────────────────────────────────────────┐
│  Master Leave Tracker Sheet Permissions         │
├─────────────────────────────────────────────────┤
│  Owner: HR Operations Team                      │
│  Editors: Payroll Coordinators (write)          │
│  Viewers: Automation Script (read-only)         │
│  Restricted: No public access                   │
└─────────────────────────────────────────────────┘
```

**Script Execution Security:**
- Script cannot modify sheet data (only reads)
- Only sends data to pre-configured webhook (no dynamic URLs)
- Logs all executions for audit trail

---

## Error Handling Strategy

### 1. Graceful Degradation

**Principle:** If one check fails, other checks should still run.

**Implementation:**
```javascript
function checkPayrollTriggers() {
  try {
    // Payroll logic...
  } catch (error) {
    Logger.log(`ERROR: ${error.message}`);
    sendSlackMessage({ text: `🚨 SYSTEM ERROR: ${error}` });
    // Continue execution - don't throw
  }
}
```

---

### 2. Validation Layers

**Layer 1: Configuration Validation**
```javascript
if (!SLACK_WEBHOOK_URL || SLACK_WEBHOOK_URL === 'YOUR_SLACK_WEBHOOK_URL_HERE') {
  Logger.log('ERROR: Webhook not configured');
  return false; // Fail fast
}
```

**Layer 2: Data Validation**
```javascript
const sheet = getSheetByName(SHEET_NAME);
if (!sheet) {
  throw new Error(`Sheet "${SHEET_NAME}" not found`);
}
```

**Layer 3: Network Validation**
```javascript
const response = UrlFetchApp.fetch(url, options);
if (response.getResponseCode() !== 200) {
  Logger.log(`Slack API error: ${response.getResponseCode()}`);
  return false;
}
```

---

### 3. Logging Strategy

**Execution Logs:**
```javascript
Logger.log('=== PAYROLL TRIGGER CHECK STARTED ===');
Logger.log(`Found ${dataRows.length} total rows`);
Logger.log(`Found ${activeEmployees.length} active employees`);
Logger.log('Today is a payroll reminder day');
Logger.log('=== PAYROLL TRIGGER CHECK COMPLETED ===');
```

**Where to View:**
1. Apps Script Editor → Executions tab
2. Filter by function name
3. View detailed logs for each run
4. Export logs for compliance audits

---

## Performance Considerations

### 1. Read Efficiency

**Current Approach:**
```javascript
const dataRange = sheet.getDataRange();  // Single API call
const allData = dataRange.getValues();   // Single read operation
```

**Why This Is Efficient:**
- One read operation for entire sheet
- All processing done in-memory
- No repeated API calls

**Scalability:**
- Works efficiently for up to ~10,000 rows
- Execution time: ~2-5 seconds for 100 employees
- Google Apps Script timeout: 6 minutes (plenty of headroom)

---

### 2. Filter Before Process

**Pattern:**
```javascript
// ✅ GOOD: Filter once, then process
const activeEmployees = allRows.filter(row => row.status === 'Active');
const doNotPayEmployees = activeEmployees.filter(row => row.payStatus.includes('DO NOT PAY'));

// ❌ BAD: Process all rows, filter later
allRows.forEach(row => {
  if (row.status === 'Active' && row.payStatus.includes('DO NOT PAY')) {
    // Process...
  }
});
```

---

### 3. Network Optimization

**Current Approach:**
- Consolidate alerts (one Slack message per alert type)
- Don't send individual message per employee

**Example:**
```javascript
// ✅ GOOD: One message with all employees
sendSlackMessage({
  text: `Employees: ${employee1}, ${employee2}, ${employee3}`
});

// ❌ BAD: Three separate messages
sendSlackMessage({ text: `Employee: ${employee1}` });
sendSlackMessage({ text: `Employee: ${employee2}` });
sendSlackMessage({ text: `Employee: ${employee3}` });
```

---

## Extensibility Points

### Future Enhancement Opportunities

1. **Multi-Channel Routing**
   - Different alerts to different Slack channels
   - Email fallback for critical alerts

2. **Historical Tracking**
   - Log each alert to a separate "Alert History" sheet
   - Track response times and compliance metrics

3. **Dynamic Configuration**
   - Store `PAYROLL_REMINDER_DAYS` in sheet settings
   - Allow per-employee custom reminder schedules

4. **Integration Hooks**
   - Webhook to HRIS system when return date approaches
   - Calendar invites for return-to-work meetings

---

## Testing Strategy

### Manual Test Functions

**Purpose:** Validate logic without waiting for scheduled triggers

```javascript
// Test payroll logic
function testPayrollTriggers() {
  checkPayrollTriggers();
  // Review logs and Slack messages
}

// Test return date logic
function testReturnTriggers() {
  checkReturnTriggers();
}

// Test Slack connection
function testSlackConnection() {
  sendSlackMessage({ text: 'Test message' });
}
```

### Test Data Scenarios

**Create these test rows in your sheet:**

1. **Normal active employee:** Status="Active", valid dates, amount set
2. **DO NOT PAY scenario:** Status="Active", Pay Status="DO NOT PAY - Limit Exceeded"
3. **Return in 7 days:** Status="Active", Return Date = today + 7 days
4. **Pending employee:** Status="Pending" (should be ignored)
5. **Missing data:** Status="Active", no Return Date (should not error)

---

## Compliance & Audit Trail

### What Gets Logged

1. **Execution Logs** (Apps Script)
   - Function start/end timestamps
   - Number of employees processed
   - Alerts triggered
   - Errors encountered

2. **Slack Messages** (Permanent Record)
   - All alerts with timestamps
   - Employee names and amounts
   - Action items sent

3. **Google Workspace Audit Logs**
   - Who installed the script
   - Permission changes
   - Sheet access patterns

### Audit Questions Answered

- "When did we receive the alert for employee X?"
  → Check Slack channel history

- "Did the script run today?"
  → Check Apps Script Executions tab

- "Who modified the automation?"
  → Check Apps Script version history

---

**Document Version:** 1.0
**Last Updated:** 2025-12-05
**Author:** Business Operations Team
