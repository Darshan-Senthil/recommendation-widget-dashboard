# Recommendation Widget Performance Dashboard

A dashboard that tracks how much recommendation widgets ("Similar Items," "Frequently Bought Together," etc.) actually contribute to revenue on an e-commerce site, built with plain HTML, CSS, and JavaScript.

**Live demo:** https://darshan-senthil.github.io/recommendation-widget-dashboard/

## Why I built this

I wanted to practice building a dashboard the way a lot of internal BI tools actually get built: no framework, no backend, just a clean HTML page pulling from a data file, similar to the kind of attribution reporting I worked on at Vue.ai for recommendation widgets across retail clients. The data here is synthetic, generated to follow realistic patterns (weekend lift, holiday spikes, gradual CTR improvement over time), not real client data.

## What it shows

- **KPI cards** – click-through rate, add-to-cart rate, revenue attributed to recommendations, and what share of total revenue that represents
- **Trend chart** – how that revenue share has moved month over month across 3 years
- **Comparison chart** – click-through rate by widget type, so you can see which widget style actually performs
- **Filters** – category, widget type, and a date range, so you can slice the data instead of only looking at totals
- **Detail table** – the 20 most recent rows for whatever's currently filtered

## Data

`data/ecommerce_recommendation_data.csv` – about 26,000 rows, one row per day per category per widget type, covering Jan 2023 through Dec 2025.

Columns:
date, category, widget_type, pageviews, widget_impressions, widget_clicks, attributable_add_to_cart, attributable_purchases, attributable_revenue, non_attributable_purchases, non_attributable_revenue, total_revenue


"Attributable" means it's tied to a widget click. "Non-attributable" is organic activity with no widget involved.

## How it's built

- `index.html` – page structure
- `style.css` – layout and styling (CSS Grid for the KPI cards, Flexbox for the filters bar)
- `script.js` – loads the CSV with PapaParse, computes the KPIs, and renders everything with Chart.js
- No frameworks, no build step. Open `index.html` through a local server (or just visit the live link above) and it runs.

## Running it locally

You can't just double-click `index.html`, since the browser blocks a local page from reading local files directly. Instead:

cd dashboard
`python3 -m http.server 8000`


Then open `http://localhost:8000` in your browser.