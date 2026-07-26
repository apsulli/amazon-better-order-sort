# **Specification: Amazon Better Order Sort Chrome Extension**

## _Sorted by Arrival Date_

## **1\. Project Overview & Architecture**

Build a lightweight **Manifest V3 Chrome Extension** that enhances the standard Amazon **"Your Orders"** page (https://www.amazon.com/your-orders/\* or regional equivalents).  
The extension injects a button/control into the Amazon order history page. When triggered, it fetches up to **5 pages of order history**, parses the expected arrival date for each item, sorts all retrieved orders chronologically by arrival date, and dynamically updates the DOM to display the sorted list directly within the main page content area.

## **2\. Core Functional Requirements**

### **A. Extension Scope & Injection**

- **Target Pages:** Matches https://www.amazon.\*/your-orders/\* and https://www.amazon.\*/gp/your-account/order-history\*.
- **Manifest Version:** Manifest V3 (using standard Content Scripts and optional Service Workers if necessary for cross-page fetch handling).

### **B. UI/UX Injections**

> 1. **Trigger Button & Controls:**

- Injects a clean, native-looking action button (e.g., _"Sort 5 Pages by Arrival Date"_) into the top sub-header/filter bar of Amazon's orders page.
- Includes a simple status indicator or spinner while fetching multiple pages (e.g., _"Fetching page 2 of 5..."_).
  > 2. **Order Container Injection:**
- Clears the standard single-page order container element and replaces it with the newly ordered composite list of items across the 5 pages.
- Preserves Amazon's native card styling, action buttons (_Track Package_, _View Order Details_, _Buy It Again_), images, and links so the UI feels completely native.

### **C. Multi-Page Scraping Engine (5 Pages)**

> 1. **Initial Page Scraping:** Parse the current active DOM page for order cards and arrival date metadata.
> 2. **Sequential/Parallel Fetching:**

- Detect the "Next Page" pagination link from the DOM.
- Asynchronously fetch() the HTML for the next pages up to **5 pages total** (or fewer if less than 5 pages exist).
- Parse response text into DOM elements using DOMParser().
  > 3. **Pagination Handling:** Ensure cookies and session headers pass natively with fetch() calls to maintain authentication across requests.

### **D. Date Parsing & Sorting Algorithm**

> 1. **Date Extraction Rules:**

- Inspect order cards for status/arrival strings (e.g., _"Arriving tomorrow"_, _"Arriving Jan 15 \- Jan 18"_, _"Delivered Yesterday"_, _"Arriving today by 10 PM"_).
- Handle relative dates (_Today_, _Tomorrow_, day of the week) by converting them into absolute Date objects relative to today's date.
- Handle range dates (e.g., _"Arriving Jan 15 \- Jan 18"_) by defaulting to either the earliest or latest date in the range (configurable/consistent fallback).
- For already delivered items, fallback to delivery date or order date if arrival date is absent.
  > 2. **Sorting Logic:**
- Sort items in ascending or descending chronological order based on the computed timestamp.
- Group items missing clear arrival dates to the bottom of the view gracefully.

## **3\. Project File Structure Requested**

Please generate the complete codebase with the following files:

Plaintext  
amazon-sort-arrival/  
├── manifest.json \# Manifest V3 configuration with appropriate host_permissions  
├── content.js \# Main injection, DOM scraping, fetching, parsing, and re-ordering logic  
├── styles.css \# Minimal styles for UI status indicators and injected buttons  
└── icons/ \# Extension icon placeholders (16, 48, 128\)

## **4\. Implementation Details & Reference Code Logic**

### **Manifest Configuration (manifest.json)**

- manifest_version: 3
- name: "Amazon Sort by Arrival Date (Multi-Page)"
- permissions: \["activeTab"\]
- host_permissions: \["https://www.amazon.com/\*", "https://www.amazon.co.uk/\*", "https://www.amazon.ca/\*", "https://www.amazon.de/\*"\]
- content_scripts: Match Amazon order pages, injecting content.js and styles.css.

### **Reference Logic Adaptation**

**Note:** Base the DOM selectors and parsing logic on the existing open-source implementation from the Firefox repository (7MinutesDead-Git/amazon-order-sort), but expand the execution loop:

JavaScript  
// Example structural loop for 5-page processing  
async function fetchAndSortFivePages() {  
 let allOrderCards \= \[\];  
 let nextPageUrl \= window.location.href;

for (let page \= 1; page \<= 5; page++) {  
 updateStatusUI(\`Fetching page ${page} of 5...\`);  
 const response \= await fetch(nextPageUrl);  
 const text \= await response.text();  
 const doc \= new DOMParser().parseFromString(text, "text/html");

    const pageCards \= parseOrderCardsFromDoc(doc);
    allOrderCards.push(...pageCards);

    const nextLink \= doc.querySelector(".a-pagination .a-last a");
    if (\!nextLink || \!nextLink.href) break;
    nextPageUrl \= nextLink.href;

}

const sortedCards \= sortCardsByArrival(allOrderCards);  
 renderSortedOrders(sortedCards);  
}

## **5\. Deliverables Requested**

> 1. **Complete manifest.json** formatted for Chrome Manifest V3.
> 2. **Robust content.js script** containing DOM selectors, relative date parsing logic, multi-page fetch loop, and native container rendering.
> 3. **Clean styles.css** for any injected loading banners or status chips.
> 4. **Step-by-step setup instructions** on how to load the unpacked extension in Google Chrome Developer Mode for testing.
