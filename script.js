/* =====================================================
   STEP 1: LOAD THE DATA
   We use PapaParse to read the CSV file. It automatically 
   turns each row into a JavaScript object using the header 
   row as keys - so row 1 becomes something like:
   { date: "2023-01-01", category: "Electronics", pageviews: 812, ... }
   ===================================================== */

Papa.parse("data/ecommerce_recommendation_data.csv", {
  download: true,      // tells PapaParse to fetch the file from that path
  header: true,        // use the first row as field names (keys)
  dynamicTyping: true, // auto-convert "812" (string) into 812 (number)
  complete: function (results) {
    // This function runs ONLY after the entire file has finished loading.
    // results.data is the array of row-objects we actually want.
    const data = results.data;
    init(data);
  }
});


/* =====================================================
   STEP 2: THE "MAIN" FUNCTION
   Everything else is coordinated from here. Keeping one 
   entry point makes it easy to see the overall flow: 
   compute KPIs -> render cards -> render charts -> render table.
   ===================================================== */

function init(data) {
  // Remove any rows that failed to parse cleanly (PapaParse sometimes 
  // adds one empty row at the end of a file) - simple safety check.
  data = data.filter(row => row.date);

  const kpis = computeKPIs(data);
  renderKPICards(kpis);

  const monthly = groupByMonth(data);
  renderTrendChart(monthly);

  const ctrByWidget = computeCTRByWidgetType(data);
  renderComparisonChart(ctrByWidget);

  renderTable(data);

  document.getElementById("last-updated").textContent =
    "Last updated: " + new Date().toLocaleDateString();
}


/* =====================================================
   STEP 3: COMPUTE KPI NUMBERS
   This is mostly .reduce() - a method that walks through 
   an array and "reduces" it down to a single value (here, 
   a running total). Pattern: 
   array.reduce((runningTotal, currentRow) => runningTotal + currentRow.field, 0)
   The final 0 is the STARTING value of runningTotal.
   ===================================================== */

function computeKPIs(data) {
  const totalImpressions = data.reduce((sum, row) => sum + row.widget_impressions, 0);
  const totalClicks = data.reduce((sum, row) => sum + row.widget_clicks, 0);
  const totalAddToCart = data.reduce((sum, row) => sum + row.attributable_add_to_cart, 0);
  const totalAttributableRevenue = data.reduce((sum, row) => sum + row.attributable_revenue, 0);
  const totalRevenue = data.reduce((sum, row) => sum + row.total_revenue, 0);

  return {
    ctr: totalClicks / totalImpressions,                     // click-through rate
    addToCartRate: totalAddToCart / totalClicks,              // clicks -> cart rate
    attributableRevenue: totalAttributableRevenue,            // raw $ from recommendations
    revenueShare: totalAttributableRevenue / totalRevenue     // % of all revenue from recs
  };
}


/* =====================================================
   STEP 4: BUILD THE KPI CARDS (DOM manipulation)
   "DOM manipulation" just means: using JavaScript to create 
   or change HTML elements after the page has already loaded.
   ===================================================== */

function renderKPICards(kpis) {
  // A plain array describing what each card should show.
  // Keeping this as data (not hardcoded HTML) makes it easy 
  // to add/remove cards later.
  const cards = [
    {
      label: "Widget Click-Through Rate",
      value: (kpis.ctr * 100).toFixed(1) + "%",
      status: kpis.ctr > 0.07 ? "status-good" : "status-warning"
    },
    {
      label: "Add-to-Cart Rate (from clicks)",
      value: (kpis.addToCartRate * 100).toFixed(1) + "%",
      status: kpis.addToCartRate > 0.3 ? "status-good" : "status-warning"
    },
    {
      label: "Revenue from Recommendations",
      value: "$" + kpis.attributableRevenue.toLocaleString(undefined, { maximumFractionDigits: 0 }),
      status: "status-good"
    },
    {
      label: "% of Total Revenue from Recs",
      value: (kpis.revenueShare * 100).toFixed(1) + "%",
      status: kpis.revenueShare > 0.4 ? "status-good" : "status-warning"
    }
  ];

  const container = document.getElementById("kpi-grid");
  // .innerHTML lets us inject a whole block of HTML at once, built 
  // from a template string. .map() turns each card object into an 
  // HTML string, .join("") glues all those strings into one.
  container.innerHTML = cards.map(card => `
    <div class="kpi-card">
      <div class="kpi-label">${card.label}</div>
      <div class="kpi-value ${card.status}">${card.value}</div>
    </div>
  `).join("");
}


/* =====================================================
   STEP 5: GROUP DATA BY MONTH (for the trend chart)
   JavaScript has no built-in "group by" - this is the 
   standard hand-written pattern for it, using .reduce() 
   to build up an object where each key is a month.
   ===================================================== */

function groupByMonth(data) {
  const grouped = {};

  data.forEach(row => {
    const month = row.date.slice(0, 7); // "2023-01-15" -> "2023-01"

    if (!grouped[month]) {
      // first time we've seen this month - start its totals at 0
      grouped[month] = { attributableRevenue: 0, totalRevenue: 0 };
    }

    grouped[month].attributableRevenue += row.attributable_revenue;
    grouped[month].totalRevenue += row.total_revenue;
  });

  // Convert the {month: {...}} object into a sorted array, and 
  // compute the % share per month - this is the shape Chart.js needs.
  const months = Object.keys(grouped).sort();
  const revenueSharePct = months.map(m =>
    (grouped[m].attributableRevenue / grouped[m].totalRevenue) * 100
  );

  return { months, revenueSharePct };
}


/* =====================================================
   STEP 6: TREND CHART (Chart.js line chart)
   ===================================================== */

function renderTrendChart(monthly) {
  const ctx = document.getElementById("trend-chart");

  new Chart(ctx, {
    type: "line",
    data: {
      labels: monthly.months, // x-axis: ["2023-01", "2023-02", ...]
      datasets: [{
        label: "% of Revenue from Recommendations",
        data: monthly.revenueSharePct, // y-axis values, same order as labels
        borderColor: "#2e6ff2",
        backgroundColor: "rgba(46, 111, 242, 0.1)",
        fill: true,
        tension: 0.3 // slightly curves the line instead of sharp angles
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        y: { ticks: { callback: value => value + "%" } }
      }
    }
  });
}


/* =====================================================
   STEP 7: COMPUTE CTR PER WIDGET TYPE (for comparison chart)
   Same group-by pattern as Step 5, just grouping by a 
   different field.
   ===================================================== */

function computeCTRByWidgetType(data) {
  const grouped = {};

  data.forEach(row => {
    const type = row.widget_type;
    if (!grouped[type]) {
      grouped[type] = { impressions: 0, clicks: 0 };
    }
    grouped[type].impressions += row.widget_impressions;
    grouped[type].clicks += row.widget_clicks;
  });

  const types = Object.keys(grouped);
  const ctrValues = types.map(t =>
    (grouped[t].clicks / grouped[t].impressions) * 100
  );

  return { types, ctrValues };
}


/* =====================================================
   STEP 8: COMPARISON CHART (Chart.js bar chart)
   ===================================================== */

function renderComparisonChart(ctrByWidget) {
  const ctx = document.getElementById("comparison-chart");

  new Chart(ctx, {
    type: "bar",
    data: {
      labels: ctrByWidget.types,
      datasets: [{
        label: "CTR (%)",
        data: ctrByWidget.ctrValues,
        backgroundColor: "#2e6ff2"
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        y: { ticks: { callback: value => value + "%" } }
      }
    }
  });
}


/* =====================================================
   STEP 9: BUILD THE TABLE
   We only show a small slice of the data (not all 26,000+ 
   rows) - real dashboards almost never dump a raw table 
   that large. Here we show the most recent 20 rows.
   ===================================================== */

function renderTable(data) {
  // sort a COPY of the data by date, descending (most recent first)
  const sorted = [...data].sort((a, b) => (a.date < b.date ? 1 : -1));
  const recent = sorted.slice(0, 20);

  const columns = ["date", "category", "widget_type", "widget_clicks", "attributable_revenue", "total_revenue"];

  // Build header row
  const headRow = document.querySelector("#detail-table thead tr");
  headRow.innerHTML = columns.map(col => `<th>${col}</th>`).join("");

  // Build data rows
  const tbody = document.querySelector("#detail-table tbody");
  tbody.innerHTML = recent.map(row => `
    <tr>
      ${columns.map(col => `<td>${row[col]}</td>`).join("")}
    </tr>
  `).join("");
}