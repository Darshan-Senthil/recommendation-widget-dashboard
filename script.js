/* =====================================================
   GLOBAL STATE
   We keep the full, unfiltered dataset here once it's loaded, 
   so filters always have the complete data to filter FROM - 
   never filtering an already-filtered subset.
   ===================================================== */

let allData = [];


/* =====================================================
   STEP 1: LOAD THE DATA
   PapaParse reads the CSV file and turns each row into a 
   JavaScript object using the header row as keys - so row 1 
   becomes something like:
   { date: "2023-01-01", category: "Electronics", pageviews: 812, ... }
   ===================================================== */

Papa.parse("data/ecommerce_recommendation_data.csv", {
  download: true,      // fetch the file from that path
  header: true,        // use the first row as field names (keys)
  dynamicTyping: true, // auto-convert "812" (string) into 812 (number)
  complete: function (results) {
    // runs ONLY after the entire file has finished loading
    const data = results.data;
    init(data);
  }
});


/* =====================================================
   STEP 2: THE "MAIN" FUNCTION
   Runs once, when the page first loads. Sets up filters and 
   does the first render using the complete dataset.
   ===================================================== */

function init(data) {
  // Remove any rows that failed to parse cleanly (PapaParse sometimes 
  // adds one empty row at the end of a file) - simple safety check.
  data = data.filter(row => row.date);

  allData = data; // save the full dataset globally for filters to use

  populateFilterOptions(allData);
  attachFilterListeners();

  renderDashboard(allData); // first render, no filters applied yet
}


/* =====================================================
   STEP 3: RENDER DASHBOARD
   This runs the full sequence - compute KPIs, draw charts, 
   build the table - on WHATEVER array is passed in. It gets 
   called once on page load with all data, and again every 
   time a filter changes with a smaller array.
   ===================================================== */

function renderDashboard(data) {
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
   STEP 4: COMPUTE KPI NUMBERS
   .reduce() walks through an array and "reduces" it down to 
   a single value (here, a running total). Pattern: 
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
   STEP 5: BUILD THE KPI CARDS (DOM manipulation)
   "DOM manipulation" means using JavaScript to create or 
   change HTML elements after the page has already loaded.
   ===================================================== */

function renderKPICards(kpis) {
  // Guard against divide-by-zero (e.g. a filter combo with no matching rows)
  const ctr = isFinite(kpis.ctr) ? kpis.ctr : 0;
  const addToCartRate = isFinite(kpis.addToCartRate) ? kpis.addToCartRate : 0;
  const revenueShare = isFinite(kpis.revenueShare) ? kpis.revenueShare : 0;

  const cards = [
    {
      label: "Widget Click-Through Rate",
      value: (ctr * 100).toFixed(1) + "%",
      status: ctr > 0.07 ? "status-good" : "status-warning"
    },
    {
      label: "Add-to-Cart Rate (from clicks)",
      value: (addToCartRate * 100).toFixed(1) + "%",
      status: addToCartRate > 0.3 ? "status-good" : "status-warning"
    },
    {
      label: "Revenue from Recommendations",
      value: "$" + kpis.attributableRevenue.toLocaleString(undefined, { maximumFractionDigits: 0 }),
      status: "status-good"
    },
    {
      label: "% of Total Revenue from Recs",
      value: (revenueShare * 100).toFixed(1) + "%",
      status: revenueShare > 0.4 ? "status-good" : "status-warning"
    }
  ];

  const container = document.getElementById("kpi-grid");
  // .innerHTML injects a whole block of HTML at once, built from a 
  // template string. .map() turns each card object into an HTML 
  // string, .join("") glues all those strings into one.
  container.innerHTML = cards.map(card => `
    <div class="kpi-card">
      <div class="kpi-label">${card.label}</div>
      <div class="kpi-value ${card.status}">${card.value}</div>
    </div>
  `).join("");
}


/* =====================================================
   STEP 6: GROUP DATA BY MONTH (for the trend chart)
   JavaScript has no built-in "group by" - this is the 
   standard hand-written pattern for it, using .forEach() 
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
  const revenueSharePct = months.map(m => {
    const g = grouped[m];
    return g.totalRevenue > 0 ? (g.attributableRevenue / g.totalRevenue) * 100 : 0;
  });

  return { months, revenueSharePct };
}


/* =====================================================
   STEP 7: TREND CHART (Chart.js line chart)
   Chart.js instances need to be DESTROYED before redrawing, 
   otherwise every filter change stacks a new chart on top of 
   the old one. We track each chart in a variable so we can 
   check "does one already exist?" before creating a new one.
   ===================================================== */

let trendChartInstance = null;

function renderTrendChart(monthly) {
  const ctx = document.getElementById("trend-chart");

  if (trendChartInstance) {
    trendChartInstance.destroy(); // remove the old chart first
  }

  trendChartInstance = new Chart(ctx, {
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
   STEP 8: COMPUTE CTR PER WIDGET TYPE (for comparison chart)
   Same group-by pattern as Step 6, just grouping by a 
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
  const ctrValues = types.map(t => {
    const g = grouped[t];
    return g.impressions > 0 ? (g.clicks / g.impressions) * 100 : 0;
  });

  return { types, ctrValues };
}


/* =====================================================
   STEP 9: COMPARISON CHART (Chart.js bar chart)
   Same destroy-before-redraw pattern as the trend chart.
   This version also draws the % value directly above each 
   bar, using a small custom plugin (no extra library needed).
   ===================================================== */

let comparisonChartInstance = null;

// A Chart.js "plugin" is just an object with lifecycle hooks. 
// afterDatasetsDraw runs AFTER Chart.js finishes drawing the bars, 
// which is exactly when we want to draw our own text on top.
const dataLabelsPlugin = {
  id: 'dataLabels',
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    chart.data.datasets.forEach((dataset, datasetIndex) => {
      const meta = chart.getDatasetMeta(datasetIndex);
      meta.data.forEach((bar, index) => {
        const value = dataset.data[index];
        ctx.save();
        ctx.fillStyle = '#1a1a1a';
        ctx.font = 'bold 13px Arial';
        ctx.textAlign = 'center';
        // bar.x = horizontal center of this bar
        // bar.y = top of the bar (where the value sits) - draw 8px above it
        ctx.fillText(value.toFixed(1) + '%', bar.x, bar.y - 8);
        ctx.restore();
      });
    });
  }
};

function renderComparisonChart(ctrByWidget) {
  const ctx = document.getElementById("comparison-chart");

  if (comparisonChartInstance) {
    comparisonChartInstance.destroy();
  }

  comparisonChartInstance = new Chart(ctx, {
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
        y: {
          ticks: { callback: value => value + "%" },
          // adds a little headroom above the tallest bar so the 
          // label text doesn't get cut off at the top of the chart
          suggestedMax: Math.max(...ctrByWidget.ctrValues) * 1.15
        }
      }
    },
    plugins: [dataLabelsPlugin] // attach our custom plugin to this chart only
  });
}

/* =====================================================
   STEP 10: BUILD THE TABLE
   We only show a small slice of the data (not all 26,000+ 
   rows) - real dashboards almost never dump a raw table 
   that large. Here we show the most recent 20 rows of 
   whatever data (filtered or not) was passed in.
   ===================================================== */

function renderTable(data) {
  const columns = ["date", "category", "widget_type", "widget_clicks", "attributable_revenue", "total_revenue"];

  const headRow = document.querySelector("#detail-table thead tr");
  headRow.innerHTML = columns.map(col => `<th>${col}</th>`).join("");

  const tbody = document.querySelector("#detail-table tbody");

  if (data.length === 0) {
    // handle the case where a filter combination matches nothing
    tbody.innerHTML = `<tr><td colspan="${columns.length}">No data matches these filters.</td></tr>`;
    return;
  }

  // sort a COPY of the data by date, descending (most recent first)
  const sorted = [...data].sort((a, b) => (a.date < b.date ? 1 : -1));
  const recent = sorted.slice(0, 20);

  tbody.innerHTML = recent.map(row => `
    <tr>
      ${columns.map(col => `<td>${row[col]}</td>`).join("")}
    </tr>
  `).join("");
}


/* =====================================================
   STEP 11: BUILD DROPDOWN OPTIONS FROM THE DATA ITSELF
   Instead of hardcoding "Electronics, Apparel, Books..." into 
   HTML, we read the UNIQUE values straight from the dataset. 
   If the data changes later, filters stay correct automatically.
   ===================================================== */

function populateFilterOptions(data) {
  // Set(...) automatically removes duplicates. [...new Set(...)] 
  // converts that back into a normal array we can loop over.
  const categories = [...new Set(data.map(row => row.category))].sort();
  const widgetTypes = [...new Set(data.map(row => row.widget_type))].sort();

  const categorySelect = document.getElementById("category-filter");
  categories.forEach(cat => {
    const option = document.createElement("option");
    option.value = cat;
    option.textContent = cat;
    categorySelect.appendChild(option);
  });

  const widgetSelect = document.getElementById("widget-filter");
  widgetTypes.forEach(type => {
    const option = document.createElement("option");
    option.value = type;
    option.textContent = type;
    widgetSelect.appendChild(option);
  });
}


/* =====================================================
   STEP 12: LISTEN FOR FILTER CHANGES
   addEventListener("change", ...) means "run this function 
   every time the user changes this element's value." The 
   same applyFilters function is attached to all four controls, 
   since any one of them changing means we need to re-filter.
   ===================================================== */

function attachFilterListeners() {
  document.getElementById("category-filter").addEventListener("change", applyFilters);
  document.getElementById("widget-filter").addEventListener("change", applyFilters);
  document.getElementById("start-date").addEventListener("change", applyFilters);
  document.getElementById("end-date").addEventListener("change", applyFilters);

  document.getElementById("reset-filters").addEventListener("click", () => {
    // reset every control back to its default, then re-filter
    document.getElementById("category-filter").value = "all";
    document.getElementById("widget-filter").value = "all";
    document.getElementById("start-date").value = "";
    document.getElementById("end-date").value = "";
    applyFilters();
  });
}


/* =====================================================
   STEP 13: THE ACTUAL FILTER LOGIC
   Reads the current value of all 4 controls, filters allData 
   down using .filter(), then re-renders everything using that 
   smaller array. Nothing else in this file changes - filtering 
   and rendering stay completely separate.
   ===================================================== */

function applyFilters() {
  const category = document.getElementById("category-filter").value;
  const widgetType = document.getElementById("widget-filter").value;
  const startDate = document.getElementById("start-date").value; // "" if empty
  const endDate = document.getElementById("end-date").value;

  const filtered = allData.filter(row => {
    if (category !== "all" && row.category !== category) return false;
    if (widgetType !== "all" && row.widget_type !== widgetType) return false;
    if (startDate && row.date < startDate) return false;
    if (endDate && row.date > endDate) return false;
    return true;
  });

  renderDashboard(filtered);
}