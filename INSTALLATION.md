# Installation Guide

Step-by-step instructions to deploy the Automated Leave Compliance System.

---

## Table of Contents
1. [Prerequisites](#prerequisites)
2. [Part 1: Set Up Google Sheet](#part-1-set-up-google-sheet)
3. [Part 2: Configure Slack Webhook](#part-2-configure-slack-webhook)
4. [Part 3: Install Google Apps Script](#part-3-install-google-apps-script)
5. [Part 4: Configure and Test](#part-4-configure-and-test)
6. [Part 5: Activate Automation](#part-5-activate-automation)
7. [Verification Checklist](#verification-checklist)
8. [Troubleshooting](#troubleshooting)

---

## Prerequisites

Before you begin, ensure you have:

- [ ] **Google Workspace Account** with access to Google Sheets
- [ ] **Slack Workspace** with admin permissions (to create incoming webhooks)
- [ ] **Permissions** to install and run Google Apps Script triggers
- [ ] **5-10 minutes** of uninterrupted time

**Technical Requirements:**
- No programming experience required
- Works on any modern web browser
- No software installation needed (everything runs in the cloud)

---

## Part 1: Set Up Google Sheet

### Step 1.1: Create the Spreadsheet

1. Go to [Google Sheets](https://sheets.google.com/)
2. Click **+ Blank** to create a new spreadsheet
3. Rename the spreadsheet to: **Master Leave Tracker**
   - Click on "Untitled spreadsheet" at the top
   - Type "Master Leave Tracker"
   - Press Enter

### Step 1.2: Set Up Columns

In **Row 1** (the header row), create these columns:

| Column | Header Name | Description |
|--------|------------|-------------|
| **A** | Employee Name | Full name of employee on leave |
| **B** | Leave Status | "Active", "Pending", or "Completed" |
| **C** | Leave Start Date | Date when leave began |
| **D** | Expected Return Date | Date when employee is scheduled to return |
| **E** | Daily Top-Up Amount | Dollar amount per day (number only, no $) |
| **F** | Current Pay Status | Calculated status (can contain "DO NOT PAY") |

**Your header row should look like this:**

```
┌──────────────┬──────────────┬─────────────┬──────────────┬─────────────┬──────────────┐
│ Employee     │ Leave        │ Leave Start │ Expected     │ Daily Top-Up│ Current Pay  │
│ Name         │ Status       │ Date        │ Return Date  │ Amount      │ Status       │
└──────────────┴──────────────┴─────────────┴──────────────┴─────────────┴──────────────┘
```

### Step 1.3: Add Sample Data (Optional)

For testing, add some sample rows:

**Row 2:**
- Employee Name: `Sarah Johnson`
- Leave Status: `Active`
- Leave Start Date: `2025-06-15` (use date picker)
- Expected Return Date: `2025-12-15` (use date picker)
- Daily Top-Up Amount: `120`
- Current Pay Status: `OK`

**Row 3:**
- Employee Name: `Marcus Chen`
- Leave Status: `Active`
- Leave Start Date: `2025-08-01`
- Expected Return Date: `2026-02-01`
- Daily Top-Up Amount: `95`
- Current Pay Status: `DO NOT PAY - Limit Exceeded`

You can also import the sample data:
1. Download [mock_data.csv](./mock_data.csv)
2. Go to **File** → **Import**
3. Upload the CSV file
4. Choose **Replace current sheet**

### Step 1.4: Format Date Columns

1. Select columns **C** and **D** (Leave Start Date and Expected Return Date)
2. Click **Format** → **Number** → **Date**
3. Verify dates display as: `12/15/2025` or similar

---

## Part 2: Configure Slack Webhook

### Step 2.1: Create Incoming Webhook

1. Go to your Slack workspace in a web browser
2. Navigate to: [https://api.slack.com/messaging/webhooks](https://api.slack.com/messaging/webhooks)
3. Click **Create your Slack app** (if you haven't already)
4. Choose **From scratch**
5. Name your app: **Leave Compliance Bot**
6. Choose your workspace
7. Click **Create App**

### Step 2.2: Activate Incoming Webhooks

1. In the app settings, click **Incoming Webhooks** (left sidebar)
2. Toggle **Activate Incoming Webhooks** to **On**
3. Scroll down and click **Add New Webhook to Workspace**
4. Select the channel where you want alerts (e.g., `#payroll-alerts` or `#hr-notifications`)
5. Click **Allow**

### Step 2.3: Copy Webhook URL

1. You'll see a **Webhook URL** that looks like:
   ```
   https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXX
   ```
2. Click **Copy** to copy this URL
3. **Save this URL** - you'll need it in Part 3

**Security Note:** This URL is like a password. Anyone with this URL can post messages to your Slack channel. Don't share it publicly.

### Step 2.4: Test the Webhook (Optional)

To verify it works, you can test it with this command in your terminal:

```bash
curl -X POST -H 'Content-type: application/json' \
--data '{"text":"Test message from Leave Compliance System"}' \
YOUR_WEBHOOK_URL_HERE
```

You should see a message appear in your Slack channel.

---

## Part 3: Install Google Apps Script

### Step 3.1: Open Script Editor

1. Go back to your **Master Leave Tracker** Google Sheet
2. Click **Extensions** → **Apps Script**
3. A new tab will open with the Apps Script editor

You'll see a default file called `Code.gs` with some placeholder code.

### Step 3.2: Replace Default Code

1. Select **all the default code** in the editor (Ctrl+A / Cmd+A)
2. Delete it
3. Go to [Code.gs](./Code.gs) in this repository
4. Copy **all the code** from that file
5. Paste it into the Apps Script editor

### Step 3.3: Configure Webhook URL

1. At the top of the code (around line 20), find this line:
   ```javascript
   const SLACK_WEBHOOK_URL = 'YOUR_SLACK_WEBHOOK_URL_HERE';
   ```

2. Replace `'YOUR_SLACK_WEBHOOK_URL_HERE'` with your actual webhook URL from Part 2.3:
   ```javascript
   const SLACK_WEBHOOK_URL = 'https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXX';
   ```

3. **Important:** Keep the single quotes around the URL!

### Step 3.4: Rename and Save Project

1. Click on **Untitled project** at the top left
2. Rename it to: **Leave Compliance Automation**
3. Click **Save** (disk icon) or press Ctrl+S / Cmd+S

---

## Part 4: Configure and Test

### Step 4.1: Authorize the Script

Before running any functions, you need to grant permissions:

1. In the Apps Script editor, find the function dropdown (near the top)
2. It currently shows `checkPayrollTriggers` or similar
3. Select **`testSlackConnection`** from the dropdown
4. Click the **Run** button (▶ play icon)

You'll see a dialog: **"Authorization required"**

5. Click **Review permissions**
6. Select your Google account
7. You may see a warning: **"Google hasn't verified this app"**
   - This is normal! It's your own script.
   - Click **Advanced**
   - Click **Go to Leave Compliance Automation (unsafe)**
8. Click **Allow**

The script will now have permission to:
- Read and write to Google Sheets
- Make network requests (to Slack)

### Step 4.2: Test Slack Connection

The `testSlackConnection` function should now run.

**Check the results:**

1. **In Apps Script:**
   - Look at the **Execution log** at the bottom of the screen
   - You should see: `✅ Slack connection test PASSED`

2. **In Slack:**
   - Go to the channel you configured
   - You should see a message: **"🧪 Test Message: Slack Integration"**

**If it worked:** ✅ Excellent! Your Slack integration is set up correctly.

**If it didn't work:** See [Troubleshooting](#troubleshooting) below.

### Step 4.3: Test Payroll Logic

1. In the function dropdown, select **`testPayrollTriggers`**
2. Click **Run** (▶ play icon)
3. Check the **Execution log**:
   - You should see messages about how many employees were found
   - Whether today is a payroll reminder day
   - What alerts were sent (if any)

**Expected behavior:**
- If today is **NOT** 3 days before the 15th or last day of the month, you'll see: "Today is NOT a payroll reminder day"
- If you have employees with "DO NOT PAY" status, you'll get a critical alert in Slack

### Step 4.4: Test Return Date Logic

1. To test this, temporarily modify your sample data:
   - In your Google Sheet, find an employee with Status = "Active"
   - Change their **Expected Return Date** to **7 days from today**
   - Example: If today is Dec 5, set return date to Dec 12

2. In Apps Script, select **`testReturnTriggers`** from the function dropdown
3. Click **Run** (▶ play icon)
4. Check Slack - you should receive a "Return to Work Reminder" message

5. **Important:** Change the date back to its original value after testing

---

## Part 5: Activate Automation

### Step 5.1: Install Time-Based Triggers

Now that you've verified everything works, activate the daily automation:

1. In the function dropdown, select **`installTriggers`**
2. Click **Run** (▶ play icon)
3. Check the **Execution log** - you should see:
   ```
   === INSTALLING TRIGGERS ===
   Created daily trigger for checkPayrollTriggers at 8:00 AM
   Created daily trigger for checkReturnTriggers at 8:00 AM
   === TRIGGERS INSTALLED SUCCESSFULLY ===
   ```

4. Check Slack - you should see a confirmation message:
   ```
   ✅ Automated Leave Compliance System Activated

   Daily triggers have been installed successfully:
   • Payroll reminders: Daily at 8:00 AM
   • Return date reminders: Daily at 8:00 AM

   The system is now monitoring the Master Leave Tracker.
   ```

### Step 5.2: Verify Triggers Are Installed

1. In Apps Script editor, click the **Triggers** icon in the left sidebar (looks like an alarm clock)
2. You should see **two triggers**:
   - `checkPayrollTriggers` - Time-driven, Day timer, 8am-9am
   - `checkReturnTriggers` - Time-driven, Day timer, 8am-9am

**This means the automation is now live!** 🎉

---

## Verification Checklist

Before considering the installation complete, verify:

- [ ] Google Sheet has correct column headers (A through F)
- [ ] Sample data is in the sheet (or real data if you're ready)
- [ ] Apps Script code is saved in the script editor
- [ ] `SLACK_WEBHOOK_URL` is correctly configured in Code.gs
- [ ] Script is authorized (you clicked "Allow" during authorization)
- [ ] `testSlackConnection()` successfully sends a message to Slack
- [ ] `testPayrollTriggers()` runs without errors
- [ ] `testReturnTriggers()` runs without errors
- [ ] `installTriggers()` has been executed
- [ ] Two triggers appear in the Triggers panel
- [ ] Slack confirmation message received after installing triggers

---

## Troubleshooting

### Problem: "Slack webhook URL not configured" error

**Solution:**
1. Make sure you replaced `'YOUR_SLACK_WEBHOOK_URL_HERE'` with your actual webhook URL
2. The URL should be wrapped in single quotes
3. Save the script (Ctrl+S / Cmd+S) after making changes
4. Try running `testSlackConnection()` again

---

### Problem: No message appears in Slack

**Check:**

1. **Webhook URL is correct:**
   - It should start with `https://hooks.slack.com/services/`
   - Copy it directly from the Slack webhook configuration page

2. **Slack channel is correct:**
   - Verify you're looking at the same channel you selected when creating the webhook
   - Check other channels in case you selected the wrong one

3. **Webhook is still active:**
   - Go to [https://api.slack.com/apps](https://api.slack.com/apps)
   - Select your app
   - Click **Incoming Webhooks**
   - Verify your webhook is listed and active

4. **Check execution logs:**
   - In Apps Script, click **View** → **Logs**
   - Look for error messages about the Slack request

---

### Problem: "Sheet 'Master Leave Tracker' not found" error

**Solution:**
1. Make sure your Google Sheet tab is named **exactly** "Master Leave Tracker"
2. Check for extra spaces before or after the name
3. If your sheet has a different name, update this line in Code.gs:
   ```javascript
   const SHEET_NAME = 'Master Leave Tracker';  // Change this to match your sheet name
   ```

---

### Problem: Authorization keeps asking for permissions

**Solution:**
1. Go to [Google Account Permissions](https://myaccount.google.com/permissions)
2. Find "Leave Compliance Automation" in the list
3. Click **Remove Access**
4. Go back to Apps Script and run the function again
5. Complete the authorization flow from scratch

---

### Problem: Triggers aren't running at 8:00 AM

**Check:**

1. **Timezone settings:**
   - In Apps Script, click **Project Settings** (gear icon in left sidebar)
   - Check **Time zone** under "General settings"
   - Make sure it matches your location
   - Change if necessary, then re-run `installTriggers()`

2. **Triggers exist:**
   - Click **Triggers** icon (alarm clock)
   - Verify two triggers are listed
   - If not, run `installTriggers()` again

3. **Execution history:**
   - Click **Executions** icon (▶ with clock)
   - Look for executions around 8:00 AM
   - Check if they succeeded or failed
   - Click on a failed execution to see error details

---

### Problem: Getting errors about dates

**Common issues:**

1. **Dates are stored as text instead of Date objects:**
   - In Google Sheets, select columns C and D
   - Click **Format** → **Number** → **Date**

2. **Invalid date format:**
   - Use Google Sheets' date picker instead of typing dates manually
   - Or use format: `YYYY-MM-DD` (e.g., `2025-12-15`)

3. **Empty date cells:**
   - The script handles this gracefully, but check execution logs
   - Ensure Active employees have Expected Return Dates

---

### Problem: Payroll reminders on wrong days

**Debug steps:**

1. Run this test function to check today's date:
   ```javascript
   function checkToday() {
     const today = new Date();
     Logger.log('Today is: ' + today.toString());
     Logger.log('Day of month: ' + today.getDate());
   }
   ```

2. Verify the script timezone matches your location (see above)

3. Manually calculate:
   - If payroll runs on the 15th, reminder should be on the 12th (15 - 3 = 12)
   - If payroll runs on the last day of the month, check what that day is:
     - March: 31st, reminder on 28th
     - April: 30th, reminder on 27th
     - February: 28th (or 29th), reminder on 25th (or 26th)

---

### Problem: "Script has timed out" error

**Cause:** Script took longer than 6 minutes to run (very rare)

**Solution:**
1. Check how many rows are in your sheet
   - Script is optimized for up to ~10,000 rows
   - If you have more, consider archiving old data
2. Review execution logs to see where it's slow
3. Contact support if this persists

---

## Advanced Configuration

### Change Alert Times

By default, reminders are sent at 8:00 AM. To change this:

1. Delete existing triggers: Run `installTriggers()` (it auto-deletes old ones)
2. Edit the `installTriggers()` function:
   ```javascript
   // Change this line:
   .atHour(8)  // Current: 8:00 AM

   // To your preferred hour (0-23):
   .atHour(9)  // 9:00 AM
   .atHour(17) // 5:00 PM
   ```
3. Save and run `installTriggers()` again

### Change Reminder Days

By default:
- Payroll reminder: 3 days before
- Return reminder: 7 days before

To change these, edit the constants at the top of Code.gs:

```javascript
const PAYROLL_REMINDER_DAYS = 3;  // Change to 2, 4, 5, etc.
const RETURN_REMINDER_DAYS = 7;   // Change to 5, 10, 14, etc.
```

Save the script. No need to reinstall triggers.

---

## Uninstalling

If you need to remove the automation:

### Step 1: Delete Triggers

1. Run the `installTriggers()` function (it deletes old triggers first)
2. Or manually: Go to **Triggers** panel → click **⋮** next to each trigger → **Delete trigger**

### Step 2: Remove Apps Script

1. In Apps Script editor, click **Project Settings**
2. Scroll down and click **Delete project**

### Step 3: Revoke Permissions

1. Go to [Google Account Permissions](https://myaccount.google.com/permissions)
2. Find "Leave Compliance Automation"
3. Click **Remove Access**

### Step 4: Deactivate Slack Webhook (Optional)

1. Go to [https://api.slack.com/apps](https://api.slack.com/apps)
2. Select your app
3. Click **Incoming Webhooks**
4. Click **Delete** next to the webhook URL

---

## Getting Help

**Need more assistance?**

1. **Review the logs:**
   - Apps Script → **View** → **Logs**
   - Apps Script → **Executions** tab (for historical runs)

2. **Check the documentation:**
   - [README.md](./README.md) - Overview and features
   - [ARCHITECTURE.md](./ARCHITECTURE.md) - Technical details
   - This file (INSTALLATION.md) - Setup guide

3. **Test functions:**
   - Use the test functions to isolate issues
   - `testSlackConnection()` - Tests Slack integration
   - `testPayrollTriggers()` - Tests payroll logic
   - `testReturnTriggers()` - Tests return date logic

---

## Next Steps

Once installation is complete:

1. **Add real employee data** to the Google Sheet
2. **Monitor Slack alerts** for the first few days
3. **Review execution logs** weekly to ensure smooth operation
4. **Set up monthly maintenance** (see README.md → Maintenance section)

**Congratulations! Your Automated Leave Compliance System is now live.** 🎉

---

**Document Version:** 1.0
**Last Updated:** 2025-12-05
