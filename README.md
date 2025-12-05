# Automated Leave Compliance System

**Serverless Payroll Monitoring for Parental Leave Programs**

[![Google Apps Script](https://img.shields.io/badge/Google%20Apps%20Script-4285F4?logo=google&logoColor=white)](https://script.google.com/)
[![Slack API](https://img.shields.io/badge/Slack%20API-4A154B?logo=slack&logoColor=white)](https://api.slack.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

---

## Project Overview

**Role**: Business Operations - Technical Assessment
**Project Type**: Internal Automation Tool
**Status**: Production-Ready

### The Problem

Managing parental leave top-up payments involves complex calculations, strict compliance deadlines, and multiple coordination points. Manual tracking creates risks:

- **Memory Errors**: Forgetting to verify top-up amounts before bi-monthly payroll
- **Compliance Failures**: Missing the "DO NOT PAY" threshold when statutory limits are exceeded
- **Coordination Gaps**: Not preparing for employee returns with adequate notice

### The Solution

This automation eliminates manual memory dependency by continuously monitoring a **Master Leave Tracker** (Google Sheet) and sending proactive alerts to Slack when action is required.

**Key Capabilities:**
1. **Payroll Nudges** - 3-day advance warning before payroll runs (15th and last day of month)
2. **Compliance Alerts** - Real-time detection of "DO NOT PAY" status violations
3. **Return Planning** - 7-day advance notice for employees returning to work

---

## Technical Stack

| Component | Technology | Purpose |
|-----------|-----------|---------|
| **Data Source** | Google Sheets | Master Leave Tracker (source of truth) |
| **Automation Engine** | Google Apps Script | Serverless JavaScript runtime |
| **Alert Delivery** | Slack Webhooks API | Real-time team notifications |
| **Hosting** | Google Workspace | Zero-cost, zero-configuration infrastructure |

**Why This Architecture?**
- **Cost**: $0 hosting fees (runs in Google Workspace container)
- **Reliability**: Managed infrastructure with 99.9% uptime SLA
- **Maintainability**: Single `Code.gs` file, no external dependencies
- **Security**: OAuth-based permissions, no credential management required

---

## Features

### 1. Payroll Reminder System

**Trigger**: 3 days before 15th and last day of each month
**Action**: Lists all employees with "Active" status who need top-up verification

```
⚠️ PAYROLL REMINDER: Friday, December 15, 2025

Payroll runs in 3 days. Please verify top-up amounts for:

• Sarah Johnson - $120/day
• Marcus Chen - $95/day
• Emily Rodriguez - Amount not set

✅ ACTION REQUIRED: Confirm top-up calculations and update spreadsheet.
```

**Edge Cases Handled:**
- Months with 28, 29, 30, or 31 days
- February in leap years
- Reminder days falling in previous month

---

### 2. "DO NOT PAY" Alert System

**Trigger**: Daily scan for employees exceeding statutory/top-up limits
**Action**: Immediate high-priority alert to prevent overpayment

```
🚨 CRITICAL ALERT: DO NOT PAY STATUS DETECTED

The following employees are in an UNPAID period:

• David Kim - Status: DO NOT PAY - Limit Exceeded

⛔ ACTION REQUIRED: Do NOT process top-up payments until status changes.
```

**Business Impact:**
- Prevents compliance violations
- Protects against accidental overpayments
- Maintains audit trail in Slack

---

### 3. Return-to-Work Coordinator

**Trigger**: 7 days before Expected Return Date
**Action**: Prompts team to confirm return and reactivate salary

```
📅 RETURN TO WORK REMINDER: Monday, December 18, 2025

The following employees return in 7 days:

• Sarah Johnson - On leave since June 15, 2025

✅ ACTION REQUIRED:
1. Confirm employee is returning as scheduled
2. Prepare to reactivate full salary
3. Update tracker if leave is being extended
4. Coordinate with HR for return-to-work process
```

---

## Installation

### Prerequisites

- Google Workspace account with access to Google Sheets
- Admin access to a Slack workspace
- Permissions to install Apps Script triggers

### Quick Start (5 minutes)

1. **Set up your Google Sheet**
   - Create a sheet named "Master Leave Tracker"
   - Add columns: Employee Name | Leave Status | Leave Start Date | Expected Return Date | Daily Top-Up Amount | Current Pay Status
   - See [mock_data.csv](./mock_data.csv) for sample structure

2. **Configure Slack webhook**
   - Go to [Slack Incoming Webhooks](https://api.slack.com/messaging/webhooks)
   - Create webhook for your target channel
   - Copy the webhook URL

3. **Install the script**
   - Open your Google Sheet
   - Go to **Extensions** → **Apps Script**
   - Delete the default `Code.gs` content
   - Paste the contents of [Code.gs](./Code.gs)
   - Update `SLACK_WEBHOOK_URL` with your webhook URL
   - Save the project (Ctrl+S / Cmd+S)

4. **Activate automation**
   - In Apps Script editor, select `installTriggers` from function dropdown
   - Click **Run** button
   - Authorize the script when prompted
   - Check Slack for confirmation message

5. **Test the system**
   - Run `testSlackConnection` to verify webhook
   - Run `testPayrollTriggers` to test payroll logic
   - Run `testReturnTriggers` to test return date logic

**Detailed setup instructions**: See [INSTALLATION.md](./INSTALLATION.md)

---

## Configuration

### Customize Alert Timing

Edit these constants in [Code.gs](./Code.gs):

```javascript
// Days before payroll to send reminder (default: 3)
const PAYROLL_REMINDER_DAYS = 3;

// Days before expected return to send reminder (default: 7)
const RETURN_REMINDER_DAYS = 7;
```

### Change Sheet Name

If your data is on a different tab:

```javascript
const SHEET_NAME = 'Master Leave Tracker';  // Update this
```

### Adjust Column Mapping

If you add/remove columns:

```javascript
const COLUMNS = {
  EMPLOYEE_NAME: 0,        // Column A
  LEAVE_STATUS: 1,         // Column B
  // ... update indices as needed
};
```

---

## Usage

### Daily Operations

**No manual intervention required.** The system runs automatically at 8:00 AM daily.

### Monitoring

- **Slack Channel**: All alerts appear in your configured channel
- **Script Logs**: View execution logs in Apps Script editor → **Executions** tab
- **Manual Testing**: Run test functions anytime to verify behavior

### Managing Triggers

View/edit triggers:
1. Open Apps Script editor
2. Click **Triggers** (alarm clock icon) in left sidebar
3. See scheduled executions and manually run if needed

Delete triggers:
- Run `installTriggers` again (auto-deletes old triggers before creating new ones)

---

## How It Works

### System Architecture

```
┌─────────────────────┐
│  Google Sheet       │
│  (Master Tracker)   │
└──────────┬──────────┘
           │
           │ Daily @ 8:00 AM
           │
┌──────────▼──────────────────────┐
│  Google Apps Script             │
│                                 │
│  1. Read Active Employees       │
│  2. Check Date Triggers         │
│  3. Build Alert Messages        │
└──────────┬──────────────────────┘
           │
           │ HTTP POST
           │
┌──────────▼──────────┐
│  Slack Webhook      │
│  (Team Channel)     │
└─────────────────────┘
```

### Decision Logic

**Payroll Trigger:**
```
IF today == 3 days before [15th OR last day of month]
  → Send list of all Active employees
```

**DO NOT PAY Alert:**
```
FOR each Active employee
  IF Current Pay Status contains "DO NOT PAY"
    → Send high-priority alert
```

**Return Date Reminder:**
```
FOR each Active employee
  IF Expected Return Date == today + 7 days
    → Send return coordination reminder
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for detailed technical design.

---

## Troubleshooting

### No Slack Messages Received

**Check:**
1. Webhook URL is correctly set in `SLACK_WEBHOOK_URL`
2. Run `testSlackConnection()` to verify webhook
3. Check Apps Script execution logs for errors
4. Verify Slack channel still exists and webhook is active

### Triggers Not Running

**Check:**
1. View **Triggers** panel in Apps Script to confirm they exist
2. Check **Executions** log for error messages
3. Re-run `installTriggers()` to reset
4. Verify you authorized all required permissions

### Wrong Employees in Alerts

**Check:**
1. "Leave Status" column must exactly match "Active" (case-insensitive)
2. Dates must be formatted as proper Date values (not text)
3. Run test functions to see logs of who was found

### Payroll Reminders on Wrong Days

**Check:**
1. System timezone in Apps Script settings
2. `PAYROLL_REMINDER_DAYS` constant value
3. Test with `Logger.log(new Date())` to verify current date

---

## Maintenance

### Regular Reviews (Monthly)

- [ ] Verify Slack webhook is still active
- [ ] Review execution logs for any recurring errors
- [ ] Confirm column structure hasn't changed
- [ ] Test all three alert types

### When Making Sheet Changes

If you add/remove columns:
1. Update `COLUMNS` constants in Code.gs
2. Test all functions before next payroll cycle

### Updating the Script

1. Make changes in Apps Script editor
2. Save (Ctrl+S / Cmd+S)
3. Run test functions to verify
4. No need to reinstall triggers unless you deleted them

---

## Demo Talking Points

**For Non-Technical Stakeholders:**
> "This tool watches our leave tracker spreadsheet and automatically reminds us when payroll is coming up or when someone is about to return. It's like having an assistant that never forgets a deadline."

**For Technical Interviewers:**
> "I designed this as a serverless compliance automation using Google Apps Script. It integrates our existing Google Sheets workflow with Slack for real-time alerts. The architecture is zero-cost, zero-maintenance, and handles all the edge cases like month-end calculations and leap years. I've documented the decision logic and included test functions for validation."

**Key Points to Highlight:**
- ✅ **Cost Optimization**: Serverless = $0 hosting fees
- ✅ **Integration Architecture**: Leveraged existing tools (Google Workspace + Slack)
- ✅ **Edge Case Handling**: Months with different days, date calculations, error handling
- ✅ **Operational Excellence**: Automated monitoring, proactive alerts, audit trail in Slack
- ✅ **Documentation**: Code comments, README, architecture docs, installation guide

---

## Repository Structure

```
Automated-Leave-Compliance-System/
├── Code.gs                 # Main automation script
├── README.md              # This file
├── ARCHITECTURE.md        # Technical design documentation
├── INSTALLATION.md        # Detailed setup guide
├── mock_data.csv          # Sample data structure
└── LICENSE                # MIT License
```

---

## Security Considerations

- **Webhook URL**: Treat as a secret. Anyone with this URL can post to your Slack channel.
- **Sheet Permissions**: Ensure only authorized users can edit the Master Leave Tracker.
- **Script Permissions**: Apps Script runs with permissions of the user who installed triggers.
- **Audit Trail**: All alerts are logged in Slack with timestamps for compliance.

---

## Future Enhancements

Potential improvements for v2:
- [ ] Historical tracking of alert patterns
- [ ] Integration with HRIS systems for automatic data sync
- [ ] Customizable alert templates per team
- [ ] Dashboard showing leave analytics
- [ ] Email fallback if Slack is unavailable

---

## Support

**Questions or Issues?**
- Review the [INSTALLATION.md](./INSTALLATION.md) guide
- Check the [ARCHITECTURE.md](./ARCHITECTURE.md) for technical details
- Review Apps Script execution logs
- Test functions are included for diagnostics

---

## License

This project is licensed under the MIT License - see [LICENSE](./LICENSE) file for details.

---

## Author

**Business Operations Team**
*Demonstrating technical capabilities for operations role assessment*

**Technical Skills Demonstrated:**
- Google Apps Script (JavaScript)
- API Integration (Slack Webhooks)
- Date/Time Logic & Edge Case Handling
- Serverless Architecture Design
- Documentation & Knowledge Transfer

---

**Built with ☕ to eliminate manual memory errors and ensure payroll compliance**
