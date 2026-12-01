let rawData = [];

const MONTHS = [
  { num: 1, name: "January" },
  { num: 2, name: "February" },
  { num: 3, name: "March" },
  { num: 4, name: "April" },
  { num: 5, name: "May" },
  { num: 6, name: "June" },
  { num: 7, name: "July" },
  { num: 8, name: "August" },
  { num: 9, name: "September" },
  { num: 10, name: "October" },
  { num: 11, name: "November" },
  { num: 12, name: "December" }
];

const PALETTE = [
  "#0f766e", "#f59e0b", "#6366f1", "#ec4899",
  "#10b981", "#ef4444", "#0ea5e9", "#8b5cf6",
  "#14b8a6", "#f97316", "#3b82f6", "#e11d48",
  "#22c55e", "#eab308", "#06b6d4", "#a855f7"
];

async function init() {
  try {
    const response = await fetch("india_agri_5yr_dataset.json");
    rawData = await response.json();
    populateDropdowns();
    updateDashboard();
  } catch (err) {
    document.getElementById("recTitle").textContent = "Dataset Not Loaded";
    document.getElementById("recReason").textContent =
      "Place india_agri_5yr_dataset.json in the same folder as index.html and run via VS Code Live Server.";
    console.error(err);
  }
}

function populateDropdowns() {
  const stateSelect = document.getElementById("stateSelect");
  const monthSelect = document.getElementById("monthSelect");
  const categorySelect = document.getElementById("categorySelect");

  const states = [...new Set(rawData.map(d => d.State))].sort();
  states.forEach(s => {
    const opt = document.createElement("option");
    opt.value = s;
    opt.textContent = s;
    if (s === "Karnataka") opt.selected = true;
    stateSelect.appendChild(opt);
  });

  MONTHS.forEach(m => {
    const opt = document.createElement("option");
    opt.value = m.num;
    opt.textContent = m.name;
    if (m.num === 10) opt.selected = true;
    monthSelect.appendChild(opt);
  });

  stateSelect.addEventListener("change", updateDashboard);
  monthSelect.addEventListener("change", updateDashboard);
  categorySelect.addEventListener("change", updateDashboard);
}

function updateDashboard() {
  const selectedState = document.getElementById("stateSelect").value;
  const selectedMonth = parseInt(document.getElementById("monthSelect").value, 10);
  const selectedCategory = document.getElementById("categorySelect").value;
  const monthObj = MONTHS.find(m => m.num === selectedMonth);

  // Filter by State and Category
  const stateCatData = rawData.filter(d =>
    d.State === selectedState &&
    (selectedCategory === "All" || d.Category === selectedCategory)
  );

  const stateMonthCatData = stateCatData.filter(d => d.Month === selectedMonth);

  const rankedCrops = computeRecommendations(stateMonthCatData);
  renderRecommendationBanner(
    rankedCrops[0],
    rankedCrops[1],
    selectedState,
    monthObj.name,
    selectedCategory
  );

  renderLineChart(stateCatData);
  renderBarChart(rankedCrops);
  renderPieChart(rankedCrops);
  renderHeatmapChart(stateCatData);
  renderBubbleChart(rankedCrops);
}

function computeRecommendations(subset) {
  const byCrop = {};
  subset.forEach(row => {
    if (!byCrop[row.Crop]) {
      byCrop[row.Crop] = {
        crop: row.Crop,
        category: row.Category,
        prices: [],
        yields: [],
        vols: [],
        inflations: [],
        arrivals: []
      };
    }
    byCrop[row.Crop].prices.push(row.Modal_Price_INR_Qtl);
    byCrop[row.Crop].yields.push(row.Yield_Kg_Ha);
    byCrop[row.Crop].vols.push(row.Price_Volatility_Index);
    byCrop[row.Crop].inflations.push(row.YoY_Inflation_Pct);
    byCrop[row.Crop].arrivals.push(row.Arrival_Tonnes);
  });

  const avg = arr => arr.reduce((a, b) => a + b, 0) / arr.length;

  const summary = Object.values(byCrop).map(item => {
    const avgPrice = avg(item.prices);
    const avgYield = avg(item.yields);
    const avgVol = avg(item.vols);
    const avgInf = avg(item.inflations);
    const avgArr = avg(item.arrivals);
    const estRevenue = (avgYield / 100) * avgPrice;
    return { ...item, avgPrice, avgYield, avgVol, avgInf, avgArr, estRevenue };
  });

  const norm = (val, min, max) => (val - min) / (max - min + 1e-9);
  const revMin = Math.min(...summary.map(s => s.estRevenue));
  const revMax = Math.max(...summary.map(s => s.estRevenue));
  const yldMin = Math.min(...summary.map(s => s.avgYield));
  const yldMax = Math.max(...summary.map(s => s.avgYield));
  const volMin = Math.min(...summary.map(s => s.avgVol));
  const volMax = Math.max(...summary.map(s => s.avgVol));
  const infMin = Math.min(...summary.map(s => s.avgInf));
  const infMax = Math.max(...summary.map(s => s.avgInf));

  summary.forEach(s => {
    s.score =
      0.40 * norm(s.estRevenue, revMin, revMax) +
      0.25 * norm(s.avgYield, yldMin, yldMax) +
      0.20 * (1 - norm(s.avgVol, volMin, volMax)) +
      0.15 * norm(s.avgInf, infMin, infMax);
  });

  return summary.sort((a, b) => b.score - a.score);
}

function renderRecommendationBanner(best, runnerUp, state, monthName, category) {
  const catLabel = category === "All" ? "All Categories" : category;
  document.getElementById("recBadge").textContent = `5-Year Historical Benchmark • ${catLabel}`;

  document.getElementById("recTitle").textContent =
    `Top Recommended Crop: ${best.crop} (${best.category}) — Suitability Index: ${(best.score * 100).toFixed(1)}/100`;

  const runnerText = runnerUp ? ` Next best alternative: ${runnerUp.crop}.` : "";
  document.getElementById("recReason").textContent =
    `Across 2022–2026 mandi records for ${state} in ${monthName}, ${best.crop} leads in combined gross revenue per hectare, yield output, and price stability.${runnerText}`;

  document.getElementById("recKpis").innerHTML = `
    <div class="kpi-box"><span>5-Yr Avg Modal Price</span><strong>₹${best.avgPrice.toFixed(0)} / Qtl</strong></div>
    <div class="kpi-box"><span>5-Yr Avg Yield</span><strong>${best.avgYield.toFixed(0)} kg/ha</strong></div>
    <div class="kpi-box"><span>Est. Gross Return</span><strong>₹${Math.round(best.estRevenue).toLocaleString("en-IN")}/ha</strong></div>
    <div class="kpi-box"><span>Volatility Index</span><strong>${best.avgVol.toFixed(2)} (${best.avgVol < 0.2 ? "Stable" : "Variable"})</strong></div>
    <div class="kpi-box"><span>Avg YoY Inflation</span><strong>+${best.avgInf.toFixed(1)}%</strong></div>
  `;
}

// 1. Dynamic-Scale Multi-Line Trend Chart (exposes subtle year-to-year differences)
function renderLineChart(stateCatData) {
  const crops = [...new Set(stateCatData.map(d => d.Crop))];
  const years = [...new Set(stateCatData.map(d => d.Year))].sort();

  const traces = crops.map((crop, idx) => {
    const yVals = years.map(yr => {
      const rows = stateCatData.filter(d => d.Crop === crop && d.Year === yr);
      return +(rows.reduce((s, r) => s + r.Modal_Price_INR_Qtl, 0) / rows.length).toFixed(1);
    });
    return {
      x: years,
      y: yVals,
      mode: "lines+markers+text",
      name: crop,
      text: yVals.map(v => `₹${Math.round(v)}`),
      textposition: "top center",
      textfont: { size: 10 },
      line: { shape: "spline", width: 3, color: PALETTE[idx % PALETTE.length] },
      marker: { size: 8, line: { width: 1.5, color: "#ffffff" } }
    };
  });

  Plotly.newPlot("lineChart", traces, {
    margin: { t: 25, r: 25, b: 45, l: 70 },
    xaxis: { title: "Year", dtick: 1, gridcolor: "#e2e8f0" },
    yaxis: {
      title: "Avg Modal Price (₹ / Quintal)",
      rangemode: "normal",
      autorange: true,
      gridcolor: "#e2e8f0"
    },
    hovermode: "x unified",
    legend: { orientation: "h", y: 1.15 }
  }, { responsive: true });
}

// 2. Side-by-Side Dual-Axis Grouped Bar Chart with Direct Labels
function renderBarChart(rankedCrops) {
  const crops = rankedCrops.map(c => c.crop);
  const tracePrice = {
    x: crops,
    y: rankedCrops.map(c => Math.round(c.avgPrice)),
    text: rankedCrops.map(c => `₹${Math.round(c.avgPrice)}`),
    textposition: "outside",
    name: "Modal Price (₹/Qtl)",
    type: "bar",
    offsetgroup: 1,
    marker: { color: "#0f766e", line: { width: 1, color: "#0d9488" } }
  };
  const traceYield = {
    x: crops,
    y: rankedCrops.map(c => Math.round(c.avgYield)),
    text: rankedCrops.map(c => `${(c.avgYield / 1000).toFixed(1)}t`),
    textposition: "outside",
    name: "Yield (kg/ha)",
    type: "bar",
    yaxis: "y2",
    offsetgroup: 2,
    marker: { color: "#f59e0b", line: { width: 1, color: "#d97706" } }
  };

  Plotly.newPlot("barChart", [tracePrice, traceYield], {
    barmode: "group",
    bargap: 0.22,
    margin: { t: 35, r: 65, b: 75, l: 65 },
    xaxis: { tickangle: -25 },
    yaxis: { title: "Price (₹/Qtl)", gridcolor: "#e2e8f0" },
    yaxis2: { title: "Yield (kg/ha)", overlaying: "y", side: "right", showgrid: false },
    legend: { orientation: "h", y: 1.15 }
  }, { responsive: true });
}

// 3. Donut Chart with Exploded Top Slice & Outside Percentages
function renderPieChart(rankedCrops) {
  const pulls = rankedCrops.map((_, idx) => (idx === 0 ? 0.08 : 0));
  Plotly.newPlot("pieChart", [{
    labels: rankedCrops.map(c => c.crop),
    values: rankedCrops.map(c => Math.round(c.avgArr)),
    type: "pie",
    hole: 0.48,
    pull: pulls,
    textinfo: "label+percent",
    textposition: "outside",
    marker: {
      colors: PALETTE,
      line: { color: "#ffffff", width: 2 }
    }
  }], {
    showlegend: false,
    margin: { t: 30, r: 30, b: 30, l: 30 }
  }, { responsive: true });
}

// 4. Annotated Seasonal Volatility Heatmap
function renderHeatmapChart(stateCatData) {
  const crops = [...new Set(stateCatData.map(d => d.Crop))];
  const monthLabels = MONTHS.map(m => m.name.slice(0, 3));

  const zMatrix = crops.map(crop =>
    MONTHS.map(m => {
      const rows = stateCatData.filter(d => d.Crop === crop && d.Month === m.num);
      return +(rows.reduce((s, r) => s + r.Price_Volatility_Index, 0) / rows.length).toFixed(2);
    })
  );

  // Build text annotations inside every heatmap tile
  const annotations = [];
  for (let i = 0; i < crops.length; i++) {
    for (let j = 0; j < monthLabels.length; j++) {
      const val = zMatrix[i][j];
      annotations.push({
        x: monthLabels[j],
        y: crops[i],
        text: val.toFixed(2),
        showarrow: false,
        font: {
          size: 11,
          color: val > 0.32 ? "#ffffff" : "#0f172a"
        }
      });
    }
  }

  Plotly.newPlot("heatmapChart", [{
    x: monthLabels,
    y: crops,
    z: zMatrix,
    type: "heatmap",
    xgap: 3,
    ygap: 3,
    colorscale: [
      [0, "#ecfdf5"],
      [0.35, "#fef08a"],
      [0.7, "#f97316"],
      [1, "#991b1b"]
    ],
    colorbar: { title: "Volatility" }
  }], {
    annotations,
    margin: { t: 20, r: 20, b: 45, l: 135 }
  }, { responsive: true });
}

// 5. Risk vs. Return Quadrant Bubble Chart
function renderBubbleChart(rankedCrops) {
  const avgVolAll = rankedCrops.reduce((s, c) => s + c.avgVol, 0) / rankedCrops.length;
  const avgRevAll = rankedCrops.reduce((s, c) => s + c.estRevenue, 0) / rankedCrops.length;

  Plotly.newPlot("bubbleChart", [{
    x: rankedCrops.map(c => +c.avgVol.toFixed(3)),
    y: rankedCrops.map(c => Math.round(c.estRevenue)),
    text: rankedCrops.map(c => `${c.crop} (+${c.avgInf.toFixed(1)}%)`),
    mode: "markers+text",
    textposition: "top center",
    textfont: { size: 11, color: "#0f172a" },
    marker: {
      size: rankedCrops.map(c => Math.max(20, c.avgArr / 190)),
      color: rankedCrops.map(c => +(c.score * 100).toFixed(1)),
      colorscale: "Tealgrn",
      showscale: true,
      line: { width: 2, color: "#0f172a" },
      colorbar: { title: "Suitability" }
    }
  }], {
    margin: { t: 25, r: 25, b: 55, l: 80 },
    xaxis: { title: "Price Volatility Index (Left = Safer, Right = Riskier)", gridcolor: "#e2e8f0" },
    yaxis: { title: "Estimated Gross Revenue (₹ / Hectare)", gridcolor: "#e2e8f0" },
    shapes: [
      {
        type: "line",
        x0: avgVolAll, x1: avgVolAll,
        y0: 0, y1: 1, yref: "paper",
        line: { color: "#94a3b8", width: 1.5, dash: "dash" }
      },
      {
        type: "line",
        x0: 0, x1: 1, xref: "paper",
        y0: avgRevAll, y1: avgRevAll,
        line: { color: "#94a3b8", width: 1.5, dash: "dash" }
      }
    ]
  }, { responsive: true });
}

init();