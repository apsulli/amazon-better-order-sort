/**
 * Amazon Better Order Sort - Content Script (Manifest V3)
 * Scrapes order cards across up to 5 pages, extracts arrival/delivery dates,
 * deduplicates cards, sorts into 3 groups (Today > Upcoming > Rest), and
 * updates DOM while maintaining native Amazon styling and container width boundaries.
 */

(function () {
  'use strict';

  // State management
  let originalOrderNodes = [];
  let originalPaginationNode = null;
  let latestPaginationNode = null;
  let currentSortedCards = [];
  let isSortAscending = true;
  let isProcessing = false;

  /**
   * Find pagination element or container wrapper in document
   */
  function findPaginationElement(doc = document) {
    const pagination = doc.querySelector('.a-pagination');
    if (!pagination) return null;

    let current = pagination;
    while (current.parentElement && current.parentElement !== doc.body) {
      const parent = current.parentElement;
      if (
        parent.classList.contains('a-pagination-container') ||
        parent.classList.contains('a-row') ||
        parent.classList.contains('a-section') ||
        parent.classList.contains('a-spacing-top-large') ||
        parent.classList.contains('a-spacing-large')
      ) {
        const hasCards = parent.querySelector('.order-card, .yo-order-card, .js-order-card, [id^="orderCard"], .a-box-group.order');
        if (!hasCards && parent.id !== 'ordersContainer' && parent.id !== 'yourOrders' && !parent.classList.contains('your-orders-content-container')) {
          return parent;
        }
      }
      if (parent.id === 'ordersContainer' || parent.id === 'yourOrders' || parent.classList.contains('your-orders-content-container') || parent.classList.contains('a-col-left')) {
        break;
      }
      current = parent;
    }

    return pagination;
  }

  const MONTH_MAP = {
    jan: 0, january: 0,
    feb: 1, february: 1,
    mar: 2, march: 2,
    apr: 3, april: 3,
    may: 4,
    jun: 5, june: 5,
    jul: 6, july: 6,
    aug: 7, august: 7,
    sep: 8, sept: 8, september: 8,
    oct: 9, october: 9,
    nov: 10, november: 10,
    dec: 11, december: 11
  };

  const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

  /**
   * Helper to safely extract text from an element without script/style contamination
   */
  function getCleanText(element) {
    if (!element) return '';
    const clone = element.cloneNode(true);
    const scriptsAndStyles = clone.querySelectorAll('script, style, noscript');
    scriptsAndStyles.forEach(node => node.remove());
    return clone.textContent ? clone.textContent.trim().replace(/\s+/g, ' ') : '';
  }

  /**
   * Extract tight date label string (e.g. "Arriving Wednesday", "Delivered Yesterday")
   */
  function extractDateLabel(rawText) {
    if (!rawText) return 'Date Missing';

    const arrivalMatch = rawText.match(/(?:Arriving|Arrives|Expected|Out for delivery)\s+[^.\n\r<>{}\[\];:]+/i);
    if (arrivalMatch) {
      let clean = arrivalMatch[0].trim();
      clean = clean.replace(/\s+(?:Your package|Buy it|Track|View|Write|Ask|More|Order\s*#).*/i, '');
      return clean;
    }

    const deliveryMatch = rawText.match(/(?:Delivered)\s+[^.\n\r<>{}\[\];:]+/i);
    if (deliveryMatch) {
      let clean = deliveryMatch[0].trim();
      clean = clean.replace(/\s+(?:Your package|Buy it|Track|View|Write|Ask|More|Order\s*#).*/i, '');
      return clean;
    }

    const orderPlacedMatch = rawText.match(/(?:Order [Pp]laced|Ordered on)\s*:?\s*[A-Za-z0-9,\s]+/i);
    if (orderPlacedMatch) {
      return orderPlacedMatch[0].trim();
    }

    return rawText.slice(0, 30).trim();
  }

  /**
   * Extract unique order ID or signature for deduplication
   */
  function getOrderIdFromCard(cardNode) {
    if (!cardNode) return Math.random().toString();

    // 1. Explicit data attribute or ID
    const attrId = cardNode.getAttribute('data-order-id') || cardNode.getAttribute('order-id') || (cardNode.id && cardNode.id.length > 5 ? cardNode.id : null);
    if (attrId) return attrId.trim();

    // 2. Link containing orderID=
    const orderLink = cardNode.querySelector('a[href*="orderID="], a[href*="order-details"]');
    if (orderLink && orderLink.href) {
      const match = orderLink.href.match(/orderID=([A-Za-z0-9-]+)/i);
      if (match) return match[1];
    }

    // 3. Regex match in clean text for Order #
    const text = getCleanText(cardNode);
    const textMatch = text.match(/(?:ORDER|Order)\s*#?\s*:?\s*(\d{3}-\d{7}-\d{7})/i);
    if (textMatch) return textMatch[1];

    // 4. Product link ASIN fallback + snippet
    const titleLink = cardNode.querySelector('a[href*="/gp/product/"], a[href*="/dp/"]');
    if (titleLink && titleLink.href) {
      const asinMatch = titleLink.href.match(/\/(?:dp|product)\/([A-Z0-9]{10})/i);
      if (asinMatch) return `${asinMatch[1]}_${text.slice(0, 30)}`;
    }

    // Fallback signature
    return text.slice(0, 100);
  }

  /**
   * Find main orders pane container strictly confined to the left column of Amazon's grid
   */
  function getOrdersContainer(doc = document) {
    const cards = parseOrderCardsFromDoc(doc);
    if (cards && cards.length > 0 && cards[0].parentElement) {
      const parent = cards[0].parentElement;
      if (parent.id !== 'a-page' && parent !== doc.body && !parent.classList.contains('a-container')) {
        return parent;
      }
    }

    const leftColumnContainer = (
      doc.querySelector('.a-fixed-right-grid-col.a-col-left') ||
      doc.querySelector('#yourOrdersOrderHistory') ||
      doc.querySelector('.your-orders-content-container') ||
      doc.querySelector('#ordersContainer') ||
      doc.querySelector('#yourOrdersContent') ||
      doc.querySelector('.js-order-card-container') ||
      doc.querySelector('#yourOrders') ||
      doc.querySelector('.order-history-content') ||
      doc.querySelector('#order-history') ||
      doc.querySelector('[data-card-identifier="OrderHistoryCard"]')
    );

    if (leftColumnContainer) return leftColumnContainer;

    if (cards && cards.length > 0) {
      return cards[0].parentElement;
    }

    return doc.querySelector('#mainContainer') || doc.querySelector('.a-container') || doc.body;
  }

  /**
   * Find order card elements within a document with comprehensive fallback selectors
   */
  function parseOrderCardsFromDoc(doc = document) {
    const selectors = [
      '.order-card',
      '.js-order-card',
      'div[id^="orderCard"]',
      'div[class*="orderCard"]',
      'div[class*="order-card"]',
      '.a-box-group.order',
      '[data-component="orderCard"]',
      '.order',
      '.yo-order-card'
    ];

    for (const selector of selectors) {
      const cards = doc.querySelectorAll(selector);
      if (cards && cards.length > 0) {
        return Array.from(cards);
      }
    }

    // Fallback: search for boxes containing order info or order details links
    const boxes = Array.from(doc.querySelectorAll('.a-box-group, .a-box'));
    const orderBoxes = boxes.filter(box => {
      const text = getCleanText(box);
      const hasOrderLink = box.querySelector('[href*="order-details"], [href*="order-summary"], [href*="orderID"], [href*="order-id"]');
      const hasOrderText = /order\s*#/i.test(text) || /order\s*placed/i.test(text) || /total/i.test(text) || /order\s*details/i.test(text);
      return hasOrderLink || hasOrderText;
    });

    if (orderBoxes.length > 0) {
      return orderBoxes;
    }

    return [];
  }

  /**
   * Parse date into epoch timestamp and 3-tier category rank:
   * Rank 1: Delivery / Delivered Today
   * Rank 2: Upcoming Deliveries (Tomorrow & Future dates)
   * Rank 3: Rest (Past deliveries & missing dates)
   */
  function parseDateString(rawText, referenceDate = new Date()) {
    if (!rawText || typeof rawText !== 'string') {
      return { timestamp: 0, label: 'Date Missing', type: 'unknown', categoryRank: 3 };
    }

    const tightLabel = extractDateLabel(rawText);
    const cleanText = tightLabel.trim().replace(/\s+/g, ' ');
    const lowerText = cleanText.toLowerCase();

    const refYear = referenceDate.getFullYear();
    const refMonth = referenceDate.getMonth();
    const refDate = referenceDate.getDate();

    // 1. Group 1: TODAY (Arriving today / Delivered today / Out for delivery)
    if (lowerText.includes('today') || lowerText.includes('out for delivery')) {
      const d = new Date(referenceDate);
      d.setHours(23, 59, 59, 999);
      const isDelivered = lowerText.includes('delivered');
      return {
        timestamp: d.getTime(),
        label: tightLabel,
        type: isDelivered ? 'delivered' : 'today',
        categoryRank: 1
      };
    }

    // 2. Relative: Tomorrow (Group 2: UPCOMING)
    if (lowerText.includes('tomorrow')) {
      const d = new Date(referenceDate);
      d.setDate(refDate + 1);
      d.setHours(23, 59, 59, 999);
      return {
        timestamp: d.getTime(),
        label: tightLabel,
        type: 'upcoming',
        categoryRank: 2
      };
    }

    // 3. Relative: Yesterday (Group 3: REST)
    if (lowerText.includes('yesterday')) {
      const d = new Date(referenceDate);
      d.setDate(refDate - 1);
      d.setHours(12, 0, 0, 0);
      return {
        timestamp: d.getTime(),
        label: tightLabel,
        type: 'delivered',
        categoryRank: 3
      };
    }

    // 4. Day of Week (e.g. "Arriving Monday") -> Group 2: UPCOMING
    for (let i = 0; i < WEEKDAYS.length; i++) {
      const dayName = WEEKDAYS[i];
      if (lowerText.includes(dayName)) {
        const currentDayIndex = referenceDate.getDay();
        let daysAhead = i - currentDayIndex;
        if (daysAhead <= 0) daysAhead += 7; // Next upcoming day
        const d = new Date(referenceDate);
        d.setDate(refDate + daysAhead);
        d.setHours(23, 59, 59, 999);
        return {
          timestamp: d.getTime(),
          label: tightLabel,
          type: 'upcoming',
          categoryRank: 2
        };
      }
    }

    // 5. Month & Day Ranges (e.g. "Jan 15 - Jan 18")
    const rangeMatch = cleanText.match(/([A-Za-z]+)\s+(\d{1,2})\s*[-–—]\s*(?:([A-Za-z]+)\s+)?(\d{1,2})/);
    if (rangeMatch) {
      const startMonthStr = rangeMatch[1].toLowerCase();
      const startDay = parseInt(rangeMatch[2], 10);
      const startMonth = MONTH_MAP[startMonthStr];

      if (startMonth !== undefined) {
        let year = refYear;
        if (startMonth < refMonth - 2) {
          year += 1;
        }
        const d = new Date(year, startMonth, startDay, 23, 59, 59);
        const isDelivered = lowerText.includes('delivered');
        const isFuture = d.getTime() >= referenceDate.getTime();
        return {
          timestamp: d.getTime(),
          label: tightLabel,
          type: isDelivered ? 'delivered' : (isFuture ? 'upcoming' : 'delivered'),
          categoryRank: isDelivered ? 3 : (isFuture ? 2 : 3)
        };
      }
    }

    // 6. Single Date (e.g. "Jan 15", "Jan 15, 2026")
    const singleDateMatch = cleanText.match(/([A-Za-z]+)\s+(\d{1,2})(?:,\s*(\d{4}))?/) ||
                            cleanText.match(/(\d{1,2})\s+([A-Za-z]+)(?:\s+(\d{4}))?/);

    if (singleDateMatch) {
      let monthStr, dayStr, yearStr;
      if (isNaN(parseInt(singleDateMatch[1], 10))) {
        monthStr = singleDateMatch[1];
        dayStr = singleDateMatch[2];
        yearStr = singleDateMatch[3];
      } else {
        dayStr = singleDateMatch[1];
        monthStr = singleDateMatch[2];
        yearStr = singleDateMatch[3];
      }

      const month = MONTH_MAP[monthStr.toLowerCase()];
      const day = parseInt(dayStr, 10);

      if (month !== undefined && !isNaN(day)) {
        let year = yearStr ? parseInt(yearStr, 10) : refYear;
        if (!yearStr) {
          if (lowerText.includes('delivered') && month > refMonth + 1) {
            year -= 1;
          } else if (!lowerText.includes('delivered') && month < refMonth - 2) {
            year += 1;
          }
        }

        const isDelivered = lowerText.includes('delivered');
        const d = new Date(year, month, day, isDelivered ? 12 : 23, 59, 59);
        const isFuture = d.getTime() >= referenceDate.getTime();

        return {
          timestamp: d.getTime(),
          label: tightLabel,
          type: isDelivered ? 'delivered' : (isFuture ? 'upcoming' : 'delivered'),
          categoryRank: isDelivered ? 3 : (isFuture ? 2 : 3)
        };
      }
    }

    // Fallback: unparseable text -> Group 3: REST
    return {
      timestamp: 0,
      label: tightLabel || 'Date Missing',
      type: 'unknown',
      categoryRank: 3
    };
  }

  /**
   * Extract arrival or delivery text from an order card DOM node
   */
  function extractDateFromCard(cardNode) {
    const preciseSelectors = [
      '.a-color-state',
      '.js-shipment-info-container h2',
      '.js-shipment-info-container .a-color-state',
      '.shipment-is-delivered .a-text-bold',
      'div[class*="delivery-status"] .a-color-state',
      'div[class*="delivery-status"]',
      '.delivery-box .a-color-state',
      '.delivery-box',
      '.a-box-header .a-color-state'
    ];

    // Search precise status elements first
    for (const selector of preciseSelectors) {
      const elements = cardNode.querySelectorAll(selector);
      for (const el of elements) {
        const text = getCleanText(el);
        if (text && (
          /arriv/i.test(text) ||
          /deliver/i.test(text) ||
          /out for delivery/i.test(text) ||
          /expected/i.test(text) ||
          /today/i.test(text) ||
          /tomorrow/i.test(text)
        )) {
          return parseDateString(text);
        }
      }
    }

    // Fallback: scan all text nodes inside card for arrival/delivery keywords
    const allElements = cardNode.querySelectorAll('*');
    for (const el of allElements) {
      if (el.children.length === 0) {
        const text = getCleanText(el);
        if (text && (
          /arriv/i.test(text) ||
          /deliver/i.test(text) ||
          /out for delivery/i.test(text)
        )) {
          return parseDateString(text);
        }
      }
    }

    // Secondary fallback: order placed date in header
    const headers = cardNode.querySelectorAll('.a-box-header, .order-info');
    for (const header of headers) {
      const text = getCleanText(header);
      if (/order placed/i.test(text) || /ordered on/i.test(text)) {
        const dateMatch = text.match(/(?:placed|ordered on)\s*:?\s*([A-Za-z]+\s+\d{1,2},\s*\d{4}|\d{1,2}\s+[A-Za-z]+\s+\d{4})/i);
        if (dateMatch) {
          const parsed = parseDateString(dateMatch[1]);
          parsed.label = `Order Placed: ${parsed.label}`;
          parsed.type = 'unknown';
          parsed.categoryRank = 3;
          return parsed;
        }
      }
    }

    return parseDateString('');
  }

  /**
   * Inject extension controls toolbar safely into Amazon DOM inside the left orders column
   */
  function injectControlBar() {
    if (document.querySelector('.amazon-sort-toolbar')) {
      return; // Toolbar already injected
    }

    const container = getOrdersContainer();
    if (!container) {
      return;
    }

    // Build Toolbar DOM securely using document.createElement and textContent
    const toolbar = document.createElement('div');
    toolbar.className = 'amazon-sort-toolbar';

    // Left Action Group
    const leftGroup = document.createElement('div');
    leftGroup.className = 'amazon-sort-group';

    const sortBtn = document.createElement('button');
    sortBtn.type = 'button';
    sortBtn.className = 'amazon-sort-btn-primary';
    sortBtn.id = 'amazon-sort-trigger-btn';
    sortBtn.textContent = '⚡ Sort 5 Pages (Today > Upcoming > Rest)';
    sortBtn.addEventListener('click', handleSortTrigger);

    const directionBtn = document.createElement('button');
    directionBtn.type = 'button';
    directionBtn.className = 'amazon-sort-btn-secondary';
    directionBtn.id = 'amazon-sort-direction-btn';
    directionBtn.textContent = isSortAscending ? 'Today First ↑' : 'Rest First ↓';
    directionBtn.addEventListener('click', toggleSortDirection);

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'amazon-sort-btn-secondary';
    resetBtn.id = 'amazon-sort-reset-btn';
    resetBtn.textContent = 'Remove Sort';
    resetBtn.style.display = 'none';
    resetBtn.addEventListener('click', handleResetView);

    leftGroup.appendChild(sortBtn);
    leftGroup.appendChild(directionBtn);
    leftGroup.appendChild(resetBtn);

    // Right Status Group
    const rightGroup = document.createElement('div');
    rightGroup.className = 'amazon-sort-group';

    const statusChip = document.createElement('span');
    statusChip.className = 'amazon-sort-status-chip';
    statusChip.id = 'amazon-sort-status-chip';
    statusChip.textContent = 'Ready to sort';

    rightGroup.appendChild(statusChip);

    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);

    // Insert toolbar inside the left column directly before order cards or top of container
    const cards = parseOrderCardsFromDoc(document);
    if (cards.length > 0 && cards[0].parentNode) {
      cards[0].parentNode.insertBefore(toolbar, cards[0]);
    } else if (container.firstChild) {
      container.insertBefore(toolbar, container.firstChild);
    } else {
      container.appendChild(toolbar);
    }
  }

  /**
   * Update Status Chip UI text and spinner state safely
   */
  function updateStatusUI(message, state = 'default') {
    const chip = document.getElementById('amazon-sort-status-chip');
    if (!chip) return;

    chip.replaceChildren();

    if (state === 'active') {
      const spinner = document.createElement('span');
      spinner.className = 'amazon-sort-spinner';
      chip.appendChild(spinner);
      chip.className = 'amazon-sort-status-chip active';
    } else if (state === 'success') {
      chip.className = 'amazon-sort-status-chip success';
    } else {
      chip.className = 'amazon-sort-status-chip';
    }

    const textNode = document.createTextNode(message);
    chip.appendChild(textNode);
  }

  /**
   * Toggle sort direction
   */
  function toggleSortDirection() {
    isSortAscending = !isSortAscending;
    const directionBtn = document.getElementById('amazon-sort-direction-btn');
    if (directionBtn) {
      directionBtn.textContent = isSortAscending ? 'Today First ↑' : 'Rest First ↓';
    }

    if (currentSortedCards.length > 0) {
      sortAndRenderCurrentCards();
    }
  }

  /**
   * Restore standard orders page view via page refresh
   */
  function handleResetView() {
    updateStatusUI('Restoring normal order page...', 'active');
    window.location.reload();
  }

  /**
   * Main multi-page fetch and sort execution handler with deduplication
   */
  async function handleSortTrigger() {
    if (isProcessing) return;
    isProcessing = true;

    const sortBtn = document.getElementById('amazon-sort-trigger-btn');
    if (sortBtn) sortBtn.disabled = true;

    const container = getOrdersContainer();
    if (!container) {
      updateStatusUI('Order container not found', 'default');
      if (sortBtn) sortBtn.disabled = false;
      isProcessing = false;
      return;
    }

    // Backup original single-page nodes and pagination if first run
    if (originalOrderNodes.length === 0) {
      originalOrderNodes = parseOrderCardsFromDoc(document).map(node => node.cloneNode(true));
      const existingPag = findPaginationElement(document);
      if (existingPag) {
        originalPaginationNode = existingPag.cloneNode(true);
      }
    }

    let rawOrderCards = [];
    let nextPageUrl = window.location.href;

    try {
      for (let page = 1; page <= 5; page++) {
        updateStatusUI(`Fetching page ${page} of 5...`, 'active');

        let pageDoc = document;
        if (page > 1) {
          const response = await fetch(nextPageUrl, { credentials: 'include' });
          if (!response.ok) break;
          const text = await response.text();
          pageDoc = new DOMParser().parseFromString(text, 'text/html');
        }

        const pageCards = parseOrderCardsFromDoc(pageDoc);
        if (!pageCards || pageCards.length === 0) break;

        // Adopt cards into active document context
        const adoptedCards = pageCards.map(card => {
          return page > 1 ? document.adoptNode(card.cloneNode(true)) : card;
        });

        rawOrderCards.push(...adoptedCards);

        // Capture pagination element from this page
        const pagePag = findPaginationElement(pageDoc);
        if (pagePag) {
          latestPaginationNode = page > 1 ? document.adoptNode(pagePag.cloneNode(true)) : pagePag.cloneNode(true);
        }

        // Parse pagination link for next page
        const nextLink = pageDoc.querySelector('.a-pagination .a-last a, li.a-last a, a[href*="startIndex"], .a-pagination li:last-child a');
        if (!nextLink || !nextLink.getAttribute('href')) break;

        // Resolve absolute URL cleanly
        const rawHref = nextLink.getAttribute('href');
        nextPageUrl = new URL(rawHref, window.location.origin).href;
      }

      // Deduplicate cards based on unique order ID or link signature
      const seenOrderIds = new Set();
      const uniqueOrderCards = [];

      for (const card of rawOrderCards) {
        const orderId = getOrderIdFromCard(card);
        if (!seenOrderIds.has(orderId)) {
          seenOrderIds.add(orderId);
          uniqueOrderCards.push(card);
        }
      }

      updateStatusUI(`Parsing ${uniqueOrderCards.length} unique orders...`, 'active');

      // Associate parsed arrival metadata with each unique card
      currentSortedCards = uniqueOrderCards.map(card => {
        const dateMeta = extractDateFromCard(card);
        return {
          node: card,
          timestamp: dateMeta.timestamp,
          dateLabel: dateMeta.label,
          dateType: dateMeta.type,
          categoryRank: dateMeta.categoryRank
        };
      });

      sortAndRenderCurrentCards();
      updateStatusUI(`Sorted ${currentSortedCards.length} unique orders!`, 'success');

      const resetBtn = document.getElementById('amazon-sort-reset-btn');
      if (resetBtn) resetBtn.style.display = 'inline-flex';

    } catch (err) {
      updateStatusUI('Sorting failed. Check console for details.', 'default');
      console.error('[Amazon Sort] Error fetching/sorting orders:', err);
    } finally {
      if (sortBtn) sortBtn.disabled = false;
      isProcessing = false;
    }
  }

  /**
   * Sort array into 3-tier hierarchy:
   * 1. Delivery/delivered today (categoryRank 1)
   * 2. Upcoming deliveries (categoryRank 2, earliest first)
   * 3. Rest (categoryRank 3, most recent past delivery first)
   */
  function sortAndRenderCurrentCards() {
    if (!currentSortedCards || currentSortedCards.length === 0) return;

    const container = getOrdersContainer();
    if (!container) return;

    currentSortedCards.sort((a, b) => {
      // Primary: Category Rank (1: Today, 2: Upcoming, 3: Rest)
      if (a.categoryRank !== b.categoryRank) {
        return isSortAscending
          ? (a.categoryRank - b.categoryRank)
          : (b.categoryRank - a.categoryRank);
      }

      // Secondary within Category 1 (Today)
      if (a.categoryRank === 1) {
        return a.timestamp - b.timestamp;
      }

      // Secondary within Category 2 (Upcoming): Earliest upcoming first
      if (a.categoryRank === 2) {
        return isSortAscending ? (a.timestamp - b.timestamp) : (b.timestamp - a.timestamp);
      }

      // Secondary within Category 3 (Rest): Most recent past delivery first
      if (a.categoryRank === 3) {
        return isSortAscending ? (b.timestamp - a.timestamp) : (a.timestamp - b.timestamp);
      }

      return 0;
    });

    const toolbar = document.querySelector('.amazon-sort-toolbar');

    // Remove existing cards from container
    const existingCards = parseOrderCardsFromDoc(document);
    existingCards.forEach(card => card.remove());

    // Remove existing pagination element to prevent duplication
    const existingPag = findPaginationElement(document);
    if (existingPag) {
      existingPag.remove();
    }

    // Append sorted nodes with injected arrival badges & color-coding
    currentSortedCards.forEach(item => {
      const cardNode = item.node;

      // Apply card color-coding highlight & outline classes
      cardNode.classList.remove('amazon-sort-card', 'amazon-sort-card-today', 'amazon-sort-card-upcoming', 'amazon-sort-card-delivered', 'amazon-sort-card-unknown');
      cardNode.classList.add('amazon-sort-card', `amazon-sort-card-${item.dateType || 'unknown'}`);

      // Remove existing tag if present
      const oldTag = cardNode.querySelector('.amazon-sort-arrival-tag');
      if (oldTag) oldTag.remove();

      // Create badge with category icons
      const tag = document.createElement('div');
      tag.className = `amazon-sort-arrival-tag ${item.dateType}`;

      let prefix = '📅';
      if (item.dateType === 'today') prefix = '🚚 TODAY:';
      else if (item.dateType === 'upcoming') prefix = '📦 UPCOMING:';
      else if (item.dateType === 'delivered') prefix = '✓ DELIVERED:';

      tag.textContent = `${prefix} ${item.dateLabel}`;

      // Prepend tag to card node safely
      if (cardNode.firstChild) {
        cardNode.insertBefore(tag, cardNode.firstChild);
      } else {
        cardNode.appendChild(tag);
      }

      container.appendChild(cardNode);
    });

    // Attach latest pagination widget at bottom below all 5 pages of cards
    const pagToAttach = latestPaginationNode || originalPaginationNode;
    if (pagToAttach) {
      container.appendChild(pagToAttach);
    }

    // Keep toolbar at top of orders column directly before first card
    if (toolbar) {
      const cards = parseOrderCardsFromDoc(document);
      if (cards.length > 0 && cards[0].parentNode) {
        cards[0].parentNode.insertBefore(toolbar, cards[0]);
      } else if (container.firstChild) {
        container.insertBefore(toolbar, container.firstChild);
      } else {
        container.appendChild(toolbar);
      }
    }
  }

  function init() {
    injectControlBar();
    // Retry periodically in case of dynamic DOM hydration
    let retries = 0;
    const interval = setInterval(() => {
      retries++;
      if (document.querySelector('.amazon-sort-toolbar') || retries > 10) {
        clearInterval(interval);
      } else {
        injectControlBar();
      }
    }, 500);
  }

  // Initialize extension controls when document is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
