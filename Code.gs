/**
 * AUTOMATED LEAVE COMPLIANCE SYSTEM
 * ==================================
 * Google Apps Script automation for monitoring parental leave payroll compliance.
 *
 * PURPOSE:
 * This script automates the "Check & Verify" process by monitoring a Master Leave Tracker
 * and sending proactive alerts to Slack when action is required. It eliminates manual
 * memory errors and ensures timely payroll processing.
 *
 * AUTHOR: Business Operations Team
 * LAST UPDATED: 2025-12-05
 */

// ============================================================================
// CONFIGURATION SECTION
// ============================================================================

/**
 * Slack Webhook URL for sending notifications.
 *
 * TO SET UP:
 * 1. Go to your Slack workspace settings
 * 2. Navigate to Apps → Incoming Webhooks
 * 3. Create a new webhook for your target channel
 * 4. Copy the webhook URL and paste it below
 *
 * IMPORTANT: Keep this URL secure. Anyone with this URL can post to your Slack channel.
 */
const SLACK_WEBHOOK_URL = 'YOUR_SLACK_WEBHOOK_URL_HERE';

/**
 * Google Sheet column indices (zero-based).
 *
 * WHY WE USE CONSTANTS:
 * If you add/remove columns in the future, you only need to update these
 * values instead of searching through all the code.
 */
const COLUMNS = {
  EMPLOYEE_NAME: 0,        // Column A: Employee Name
  LEAVE_STATUS: 1,         // Column B: Leave Status (Active, Pending, Completed)
  LEAVE_START_DATE: 2,     // Column C: Leave Start Date
  EXPECTED_RETURN_DATE: 3, // Column D: Expected Return Date
  DAILY_TOP_UP_AMOUNT: 4,  // Column E: Daily Top-Up Amount
  CURRENT_PAY_STATUS: 5    // Column F: Current Pay Status (calculated: "DO NOT PAY" if limit exceeded)
};

/**
 * Number of days before payroll to send reminder.
 * Default: 3 days (gives team time to verify and enter top-ups)
 */
const PAYROLL_REMINDER_DAYS = 3;

/**
 * Number of days before expected return to send reminder.
 * Default: 7 days (one week notice to coordinate return-to-work process)
 */
const RETURN_REMINDER_DAYS = 7;

/**
 * Name of the Google Sheet tab to monitor.
 * Change this if your data is on a different sheet tab.
 */
const SHEET_NAME = 'Master Leave Tracker';

// ============================================================================
// CUSTOM MENU FOR DEMOS
// ============================================================================

/**
 * CUSTOM MENU - Created when spreadsheet opens
 * --------------------------------------------
 * Adds a "Leave Compliance" menu to the Google Sheet toolbar.
 * Perfect for live demos - no need to open the script editor!
 *
 * MENU OPTIONS:
 * - Run All Checks Now: Triggers all three jobs immediately
 * - Test Slack Connection: Verifies webhook is working
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🔔 Leave Compliance')
    .addItem('▶️ Run All Checks Now', 'runAllChecks')
    .addSeparator()
    .addItem('🧪 Test Slack Connection', 'testSlackConnection')
    .addToUi();
}

/**
 * RUN ALL CHECKS - Demo Function
 * ------------------------------
 * Runs all three compliance checks immediately, regardless of date.
 * Use this for live demos to show the system in action.
 *
 * WHAT IT DOES:
 * 1. Scans for active employees needing payroll top-ups
 * 2. Checks for "DO NOT PAY" red flags
 * 3. Looks for employees returning soon
 * 4. Sends all applicable alerts to Slack
 */
function runAllChecks() {
  const ui = SpreadsheetApp.getUi();

  try {
    Logger.log('=== RUNNING ALL CHECKS (DEMO MODE) ===');

    // Get sheet data once
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    if (!sheet) {
      ui.alert('Error', `Sheet "${SHEET_NAME}" not found.`, ui.ButtonSet.OK);
      return;
    }

    const dataRows = sheet.getDataRange().getValues().slice(1);
    const activeEmployees = dataRows.filter(row => {
      const status = row[COLUMNS.LEAVE_STATUS];
      return status && status.toString().trim().toLowerCase() === 'active';
    });

    if (activeEmployees.length === 0) {
      ui.alert('No Active Employees', 'No employees with "Active" leave status found.', ui.ButtonSet.OK);
      return;
    }

    let alertsSent = 0;

    // Job 1: Payroll reminder (always send in demo mode)
    sendPayrollReminder(activeEmployees);
    alertsSent++;

    // Job 2: DO NOT PAY check
    const doNotPayEmployees = activeEmployees.filter(row => {
      const payStatus = row[COLUMNS.CURRENT_PAY_STATUS];
      return payStatus && payStatus.toString().toUpperCase().includes('DO NOT PAY');
    });
    if (doNotPayEmployees.length > 0) {
      sendDoNotPayAlert(doNotPayEmployees);
      alertsSent++;
    }

    // Job 3: Return date check (show anyone returning in next 14 days for demo)
    const today = new Date();
    const returningEmployees = activeEmployees.filter(row => {
      const returnDate = row[COLUMNS.EXPECTED_RETURN_DATE];
      if (!returnDate) return false;
      const returnDateObj = returnDate instanceof Date ? returnDate : new Date(returnDate);
      const daysUntilReturn = Math.round((returnDateObj - today) / 86400000);
      return daysUntilReturn > 0 && daysUntilReturn <= 14;
    });
    if (returningEmployees.length > 0) {
      const targetDate = new Date(today);
      targetDate.setDate(today.getDate() + 7);
      sendReturnDateReminder(returningEmployees, targetDate);
      alertsSent++;
    }

    Logger.log(`=== DEMO COMPLETE: ${alertsSent} alerts sent ===`);
    ui.alert('✅ Checks Complete', `Sent ${alertsSent} alert(s) to Slack!\n\nCheck your Slack channel.`, ui.ButtonSet.OK);

  } catch (error) {
    Logger.log(`ERROR in runAllChecks: ${error.message}`);
    ui.alert('Error', `Something went wrong: ${error.message}`, ui.ButtonSet.OK);
  }
}

// ============================================================================
// MAIN AUTOMATION FUNCTIONS
// ============================================================================

/**
 * PAYROLL TRIGGER FUNCTION
 * ------------------------
 * Runs daily to check for two critical scenarios:
 *
 * LOGIC A - "Pay Nudge":
 *   Checks if TODAY is 3 days before a payroll run (15th and last day of month).
 *   Sends alert listing all active employees who need top-up verification.
 *
 * LOGIC B - "Red Flag":
 *   Checks if any employee has "DO NOT PAY" status.
 *   Sends HIGH PRIORITY alert for employees in unpaid period.
 *
 * HOW IT WORKS:
 * 1. Opens the Google Sheet and gets all data rows
 * 2. Filters for employees with Status == "Active"
 * 3. Checks today's date against payroll schedule
 * 4. Sends consolidated Slack alerts if action is needed
 *
 * DESIGNED TO RUN: Daily at 8:00 AM (configured via time-based trigger)
 */
function checkPayrollTriggers() {
  try {
    Logger.log('=== PAYROLL TRIGGER CHECK STARTED ===');

    // Get the Google Sheet data
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    if (!sheet) {
      throw new Error(`Sheet "${SHEET_NAME}" not found. Please check the SHEET_NAME configuration.`);
    }

    // Get all data (skip header row)
    const dataRange = sheet.getDataRange();
    const allData = dataRange.getValues();
    const dataRows = allData.slice(1); // Remove header row

    Logger.log(`Found ${dataRows.length} total rows in sheet`);

    // Filter for Active employees only
    const activeEmployees = dataRows.filter(row => {
      const status = row[COLUMNS.LEAVE_STATUS];
      return status && status.toString().trim().toLowerCase() === 'active';
    });

    Logger.log(`Found ${activeEmployees.length} active employees`);

    if (activeEmployees.length === 0) {
      Logger.log('No active employees to process. Exiting.');
      return;
    }

    // LOGIC A: Check if today is 3 days before payroll
    const today = new Date();
    const isPayrollReminderDay = isPayrollReminderDate(today);

    if (isPayrollReminderDay) {
      Logger.log('Today is a payroll reminder day (3 days before payroll)');
      sendPayrollReminder(activeEmployees);
    } else {
      Logger.log('Today is NOT a payroll reminder day');
    }

    // LOGIC B: Check for "DO NOT PAY" red flags
    const doNotPayEmployees = activeEmployees.filter(row => {
      const payStatus = row[COLUMNS.CURRENT_PAY_STATUS];
      return payStatus && payStatus.toString().trim().toUpperCase().includes('DO NOT PAY');
    });

    if (doNotPayEmployees.length > 0) {
      Logger.log(`ALERT: Found ${doNotPayEmployees.length} employees with DO NOT PAY status`);
      sendDoNotPayAlert(doNotPayEmployees);
    } else {
      Logger.log('No DO NOT PAY alerts needed');
    }

    Logger.log('=== PAYROLL TRIGGER CHECK COMPLETED ===');

  } catch (error) {
    Logger.log(`ERROR in checkPayrollTriggers: ${error.message}`);

    // Send error notification to Slack
    const errorMessage = {
      text: `🚨 *SYSTEM ERROR: Payroll Trigger Failed*\n\`\`\`${error.message}\`\`\`\nPlease check the script logs.`
    };
    sendSlackMessage(errorMessage);
  }
}

/**
 * RETURN DATE TRIGGER FUNCTION
 * ----------------------------
 * Runs daily to check if any employee is returning to work in 7 days.
 *
 * PURPOSE:
 * Gives the team advance notice to:
 * - Confirm the employee is actually returning (not extending leave)
 * - Prepare to reactivate full salary
 * - Coordinate with HR for return-to-work process
 *
 * HOW IT WORKS:
 * 1. Gets all Active employees from the sheet
 * 2. Checks if Expected Return Date is exactly 7 days from today
 * 3. Sends Slack alert for each employee returning in 7 days
 *
 * DESIGNED TO RUN: Daily at 8:00 AM (configured via time-based trigger)
 */
function checkReturnTriggers() {
  try {
    Logger.log('=== RETURN DATE TRIGGER CHECK STARTED ===');

    // Get the Google Sheet data
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    if (!sheet) {
      throw new Error(`Sheet "${SHEET_NAME}" not found. Please check the SHEET_NAME configuration.`);
    }

    // Get all data (skip header row)
    const dataRange = sheet.getDataRange();
    const allData = dataRange.getValues();
    const dataRows = allData.slice(1); // Remove header row

    // Filter for Active employees only
    const activeEmployees = dataRows.filter(row => {
      const status = row[COLUMNS.LEAVE_STATUS];
      return status && status.toString().trim().toLowerCase() === 'active';
    });

    Logger.log(`Checking return dates for ${activeEmployees.length} active employees`);

    // Calculate target date (7 days from now)
    const today = new Date();
    const targetDate = new Date(today);
    targetDate.setDate(today.getDate() + RETURN_REMINDER_DAYS);

    // Find employees returning on target date
    const returningEmployees = activeEmployees.filter(row => {
      const returnDate = row[COLUMNS.EXPECTED_RETURN_DATE];

      // Skip if no return date set
      if (!returnDate) {
        return false;
      }

      // Convert to Date object if it's not already
      const returnDateObj = returnDate instanceof Date ? returnDate : new Date(returnDate);

      // Check if dates match (ignore time component)
      return isSameDate(returnDateObj, targetDate);
    });

    Logger.log(`Found ${returningEmployees.length} employees returning in ${RETURN_REMINDER_DAYS} days`);

    // Send alert for each returning employee
    if (returningEmployees.length > 0) {
      sendReturnDateReminder(returningEmployees, targetDate);
    }

    Logger.log('=== RETURN DATE TRIGGER CHECK COMPLETED ===');

  } catch (error) {
    Logger.log(`ERROR in checkReturnTriggers: ${error.message}`);

    // Send error notification to Slack
    const errorMessage = {
      text: `🚨 *SYSTEM ERROR: Return Date Trigger Failed*\n\`\`\`${error.message}\`\`\`\nPlease check the script logs.`
    };
    sendSlackMessage(errorMessage);
  }
}

// ============================================================================
// HELPER FUNCTIONS - Date Logic
// ============================================================================

/**
 * Determines if a given date is a "payroll reminder day"
 * (i.e., 3 days before the 15th or last day of the month)
 *
 * PAYROLL SCHEDULE:
 * - Payroll runs on the 15th of each month
 * - Payroll runs on the last day of each month
 *
 * EDGE CASES HANDLED:
 * - Months with 28, 29, 30, or 31 days
 * - February in leap years
 * - When reminder day falls in previous month
 *
 * @param {Date} date - The date to check
 * @returns {boolean} - True if this is a payroll reminder day
 */
function isPayrollReminderDate(date) {
  const currentDay = date.getDate();
  const currentMonth = date.getMonth();
  const currentYear = date.getFullYear();

  // Calculate the last day of current month
  const lastDayOfMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

  // Check if today is 3 days before the 15th
  const daysUntil15th = 15 - currentDay;
  const isReminder15th = (daysUntil15th === PAYROLL_REMINDER_DAYS);

  // Check if today is 3 days before last day of month
  const daysUntilLastDay = lastDayOfMonth - currentDay;
  const isReminderLastDay = (daysUntilLastDay === PAYROLL_REMINDER_DAYS);

  Logger.log(`Date check: Day ${currentDay}, Last day of month: ${lastDayOfMonth}`);
  Logger.log(`Days until 15th: ${daysUntil15th}, Days until last day: ${daysUntilLastDay}`);

  return isReminder15th || isReminderLastDay;
}

/**
 * Checks if two dates are the same day (ignoring time component)
 *
 * @param {Date} date1 - First date
 * @param {Date} date2 - Second date
 * @returns {boolean} - True if dates are the same day
 */
function isSameDate(date1, date2) {
  return date1.getFullYear() === date2.getFullYear() &&
         date1.getMonth() === date2.getMonth() &&
         date1.getDate() === date2.getDate();
}

/**
 * Formats a date as a readable string
 *
 * @param {Date} date - Date to format
 * @returns {string} - Formatted date (e.g., "Monday, December 15, 2025")
 */
function formatDate(date) {
  const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  return date.toLocaleDateString('en-US', options);
}

// ============================================================================
// HELPER FUNCTIONS - Slack Messaging
// ============================================================================

/**
 * Sends a Slack message about upcoming payroll
 * Lists all active employees who need top-up verification
 *
 * @param {Array} employees - Array of employee data rows
 */
function sendPayrollReminder(employees) {
  const today = new Date();
  const currentDay = today.getDate();
  const currentMonth = today.getMonth();
  const currentYear = today.getFullYear();

  // Determine which payroll date we're approaching
  let payrollDate;
  if (15 - currentDay === PAYROLL_REMINDER_DAYS) {
    payrollDate = new Date(currentYear, currentMonth, 15);
  } else {
    const lastDayOfMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    payrollDate = new Date(currentYear, currentMonth, lastDayOfMonth);
  }

  // Build employee list
  const employeeList = employees.map(row => {
    const name = row[COLUMNS.EMPLOYEE_NAME];
    const topUpAmount = row[COLUMNS.DAILY_TOP_UP_AMOUNT];
    const topUpDisplay = topUpAmount ? `$${topUpAmount}/day` : 'Amount not set';
    return `• *${name}* - ${topUpDisplay}`;
  }).join('\n');

  const message = {
    text: `⚠️ *PAYROLL REMINDER: ${formatDate(payrollDate)}*\n\n` +
          `Payroll runs in *${PAYROLL_REMINDER_DAYS} days*. Please verify top-up amounts for the following employees:\n\n` +
          `${employeeList}\n\n` +
          `✅ *ACTION REQUIRED:* Confirm top-up calculations and update spreadsheet before payroll processing.`
  };

  sendSlackMessage(message);
  Logger.log('Payroll reminder sent to Slack');
}

/**
 * Sends a HIGH PRIORITY alert about employees with "DO NOT PAY" status
 *
 * @param {Array} employees - Array of employee data rows with DO NOT PAY status
 */
function sendDoNotPayAlert(employees) {
  const employeeList = employees.map(row => {
    const name = row[COLUMNS.EMPLOYEE_NAME];
    const payStatus = row[COLUMNS.CURRENT_PAY_STATUS];
    return `• *${name}* - Status: ${payStatus}`;
  }).join('\n');

  const message = {
    text: `🚨 *CRITICAL ALERT: DO NOT PAY STATUS DETECTED*\n\n` +
          `The following employees are currently in an UNPAID period:\n\n` +
          `${employeeList}\n\n` +
          `⛔ *ACTION REQUIRED:* Do NOT process top-up payments for these employees until status changes.\n` +
          `This indicates they have exceeded their statutory or top-up limit.`
  };

  sendSlackMessage(message);
  Logger.log('DO NOT PAY alert sent to Slack');
}

/**
 * Sends a reminder about employees returning to work in 7 days
 *
 * @param {Array} employees - Array of employee data rows
 * @param {Date} returnDate - The date they're expected to return
 */
function sendReturnDateReminder(employees, returnDate) {
  const employeeList = employees.map(row => {
    const name = row[COLUMNS.EMPLOYEE_NAME];
    const leaveStartDate = row[COLUMNS.LEAVE_START_DATE];
    const startDateDisplay = leaveStartDate ? formatDate(new Date(leaveStartDate)) : 'Unknown';
    return `• *${name}* - On leave since ${startDateDisplay}`;
  }).join('\n');

  const message = {
    text: `📅 *RETURN TO WORK REMINDER: ${formatDate(returnDate)}*\n\n` +
          `The following employees are scheduled to return in *${RETURN_REMINDER_DAYS} days*:\n\n` +
          `${employeeList}\n\n` +
          `✅ *ACTION REQUIRED:* \n` +
          `1. Confirm with employee that they are returning as scheduled\n` +
          `2. If return is confirmed, prepare to reactivate full salary\n` +
          `3. If leave is being extended, update the Expected Return Date in the tracker\n` +
          `4. Coordinate with HR for return-to-work process`
  };

  sendSlackMessage(message);
  Logger.log(`Return date reminder sent for ${employees.length} employees`);
}

/**
 * SLACK WEBHOOK FUNCTION
 * ----------------------
 * Sends a message to Slack via webhook URL
 *
 * HOW IT WORKS:
 * 1. Takes a message object (must have a 'text' property)
 * 2. Converts it to JSON format
 * 3. Sends HTTP POST request to the Slack webhook URL
 * 4. Logs the result for debugging
 *
 * ERROR HANDLING:
 * - Validates that webhook URL is configured
 * - Catches and logs any network errors
 * - Returns success/failure status
 *
 * @param {Object} message - Message object with 'text' property
 * @returns {boolean} - True if message sent successfully
 */
function sendSlackMessage(message) {
  try {
    // Validate webhook URL is configured
    if (!SLACK_WEBHOOK_URL || SLACK_WEBHOOK_URL === 'YOUR_SLACK_WEBHOOK_URL_HERE') {
      Logger.log('ERROR: Slack webhook URL not configured. Please update SLACK_WEBHOOK_URL constant.');
      return false;
    }

    // Prepare the HTTP request
    const options = {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(message),
      muteHttpExceptions: true // Don't throw errors, we'll handle them
    };

    // Send the request
    const response = UrlFetchApp.fetch(SLACK_WEBHOOK_URL, options);
    const responseCode = response.getResponseCode();

    if (responseCode === 200) {
      Logger.log('Slack message sent successfully');
      return true;
    } else {
      Logger.log(`Slack API error: ${responseCode} - ${response.getContentText()}`);
      return false;
    }

  } catch (error) {
    Logger.log(`ERROR sending Slack message: ${error.message}`);
    return false;
  }
}

// ============================================================================
// INSTALLATION & SETUP FUNCTIONS
// ============================================================================

/**
 * TRIGGER INSTALLATION FUNCTION
 * -----------------------------
 * Sets up daily time-based triggers for the automation
 *
 * HOW TO USE:
 * 1. Open the Script Editor
 * 2. Select "installTriggers" from the function dropdown
 * 3. Click the Run button
 * 4. Authorize the script when prompted
 *
 * WHAT IT DOES:
 * - Creates a daily trigger for checkPayrollTriggers() at 8:00 AM
 * - Creates a daily trigger for checkReturnTriggers() at 8:00 AM
 * - Deletes any existing triggers to prevent duplicates
 *
 * NOTE: You only need to run this function ONCE during initial setup.
 */
function installTriggers() {
  try {
    Logger.log('=== INSTALLING TRIGGERS ===');

    // Delete any existing triggers to prevent duplicates
    const existingTriggers = ScriptApp.getProjectTriggers();
    existingTriggers.forEach(trigger => {
      ScriptApp.deleteTrigger(trigger);
      Logger.log(`Deleted existing trigger: ${trigger.getHandlerFunction()}`);
    });

    // Create daily trigger for payroll checks at 8:00 AM
    ScriptApp.newTrigger('checkPayrollTriggers')
      .timeBased()
      .atHour(8)
      .everyDays(1)
      .create();
    Logger.log('Created daily trigger for checkPayrollTriggers at 8:00 AM');

    // Create daily trigger for return date checks at 8:00 AM
    ScriptApp.newTrigger('checkReturnTriggers')
      .timeBased()
      .atHour(8)
      .everyDays(1)
      .create();
    Logger.log('Created daily trigger for checkReturnTriggers at 8:00 AM');

    Logger.log('=== TRIGGERS INSTALLED SUCCESSFULLY ===');
    Logger.log('The automation will now run daily at 8:00 AM');

    // Send confirmation to Slack
    const message = {
      text: `✅ *Automated Leave Compliance System Activated*\n\n` +
            `Daily triggers have been installed successfully:\n` +
            `• Payroll reminders: Daily at 8:00 AM\n` +
            `• Return date reminders: Daily at 8:00 AM\n\n` +
            `The system is now monitoring the Master Leave Tracker.`
    };
    sendSlackMessage(message);

  } catch (error) {
    Logger.log(`ERROR installing triggers: ${error.message}`);
    throw error;
  }
}

/**
 * MANUAL TEST FUNCTION - Payroll Triggers
 * ---------------------------------------
 * Test the payroll trigger logic without waiting for the scheduled time
 *
 * HOW TO USE:
 * 1. Open Script Editor
 * 2. Select "testPayrollTriggers" from function dropdown
 * 3. Click Run
 * 4. Check Slack for test messages
 */
function testPayrollTriggers() {
  Logger.log('=== MANUAL TEST: Payroll Triggers ===');
  checkPayrollTriggers();
  Logger.log('Test complete. Check Slack for messages and review logs above.');
}

/**
 * MANUAL TEST FUNCTION - Return Date Triggers
 * -------------------------------------------
 * Test the return date trigger logic without waiting for the scheduled time
 *
 * HOW TO USE:
 * 1. Open Script Editor
 * 2. Select "testReturnTriggers" from function dropdown
 * 3. Click Run
 * 4. Check Slack for test messages
 */
function testReturnTriggers() {
  Logger.log('=== MANUAL TEST: Return Date Triggers ===');
  checkReturnTriggers();
  Logger.log('Test complete. Check Slack for messages and review logs above.');
}

/**
 * MANUAL TEST FUNCTION - Slack Integration
 * ----------------------------------------
 * Test that Slack webhook is configured correctly
 *
 * HOW TO USE:
 * 1. Open Script Editor
 * 2. Select "testSlackConnection" from function dropdown
 * 3. Click Run
 * 4. Check Slack for test message
 */
function testSlackConnection() {
  Logger.log('=== TESTING SLACK CONNECTION ===');

  const testMessage = {
    text: `🧪 *Test Message: Slack Integration*\n\n` +
          `If you're seeing this message, the webhook is configured correctly!\n\n` +
          `Timestamp: ${new Date().toISOString()}`
  };

  const success = sendSlackMessage(testMessage);

  if (success) {
    Logger.log('✅ Slack connection test PASSED');
  } else {
    Logger.log('❌ Slack connection test FAILED - check webhook URL configuration');
  }
}
