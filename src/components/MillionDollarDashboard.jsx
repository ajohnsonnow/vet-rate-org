/**
 * Vet-Rate.org - The Million Dollar Dashboard
 * Copyright (c) 2024-2026 Anthony Johnson
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * "The Whoa Factor" - Lifetime Value Financial Projector
 * Shows veterans the TRUE generational wealth of their VA rating
 *
 * Most veterans see "$3,000 a month." They don't realize that a
 * 100% P&T rating is actually a $2.5 MILLION asset.
 */

import { useState, useEffect, useMemo } from "react";
import ResponsiveModal from "./common/ResponsiveModal";
import HeaderCloseSlot from "./common/HeaderCloseSlot";
import {
  getMyRatings,
  hasMyRatings,
  getVeteranProfile,
} from "../utils/veteranProfile";
import { calculateVARating } from "../utils/vaCalculator";
import BilateralIssuesSummary from "./BilateralIssuesSummary";
import { checkSMCSHousebound } from "../utils/smcDetector";
import { stateBenefits } from "../data/stateBenefits.js";
import {
  getCurrentYearRates,
  getHistoricalRate,
} from "../data/vaPayRatesHistorical";
import ReportBugLink from "./ReportBugLink";
import RateTableNotice from "./RateTableNotice";
import { formatMoney, formatWholeDollars } from "../utils/rateFormat";
import useCloseLabel from "../hooks/useCloseLabel";

/**
 * State Property Tax Exemptions for 100% Disabled Veterans
 * Annual savings estimate
 */
const STATE_PROPERTY_TAX_EXEMPTIONS = {
  Alabama: { exemption: "Full", annualValue: 2500 },
  Alaska: { exemption: "First $150k", annualValue: 3000 },
  Arizona: { exemption: "First $4,117", annualValue: 600 },
  Arkansas: { exemption: "Full", annualValue: 2000 },
  California: { exemption: "Up to $150k", annualValue: 1500 },
  Colorado: { exemption: "50%", annualValue: 2500 },
  Connecticut: { exemption: "Up to $1,500", annualValue: 1500 },
  Delaware: { exemption: "Full", annualValue: 1500 },
  Florida: { exemption: "Full", annualValue: 5000 },
  Georgia: { exemption: "Full", annualValue: 3000 },
  Hawaii: { exemption: "Full", annualValue: 4000 },
  Idaho: { exemption: "Up to $100k", annualValue: 1500 },
  Illinois: { exemption: "Up to $100k", annualValue: 2500 },
  Indiana: { exemption: "Full", annualValue: 2000 },
  Iowa: { exemption: "Full", annualValue: 3000 },
  Kansas: { exemption: "Full", annualValue: 2500 },
  Kentucky: { exemption: "Full", annualValue: 1800 },
  Louisiana: { exemption: "First $75k", annualValue: 1200 },
  Maine: { exemption: "Up to $6k", annualValue: 6000 },
  Maryland: { exemption: "Full", annualValue: 3500 },
  Massachusetts: { exemption: "Up to $1k", annualValue: 1000 },
  Michigan: { exemption: "Full", annualValue: 2500 },
  Minnesota: { exemption: "Up to $300k", annualValue: 4000 },
  Mississippi: { exemption: "Full", annualValue: 1500 },
  Missouri: { exemption: "Full", annualValue: 2000 },
  Montana: { exemption: "Full", annualValue: 2000 },
  Nebraska: { exemption: "Full", annualValue: 3500 },
  Nevada: { exemption: "Full", annualValue: 4000 },
  "New Hampshire": { exemption: "Full", annualValue: 5500 },
  "New Jersey": { exemption: "Full", annualValue: 8000 },
  "New Mexico": { exemption: "Full", annualValue: 2000 },
  "New York": { exemption: "Partial", annualValue: 3000 },
  "North Carolina": { exemption: "First $45k", annualValue: 800 },
  "North Dakota": { exemption: "Full", annualValue: 2500 },
  Ohio: {
    exemption: "Partial (Homestead Exemption up to $50k)",
    annualValue: 700,
  },
  Oklahoma: { exemption: "Full", annualValue: 2000 },
  Oregon: { exemption: "Up to $24k", annualValue: 3500 },
  Pennsylvania: { exemption: "Full", annualValue: 3000 },
  "Rhode Island": { exemption: "Full", annualValue: 4500 },
  "South Carolina": { exemption: "Full", annualValue: 2500 },
  "South Dakota": { exemption: "Full", annualValue: 2500 },
  Tennessee: { exemption: "Full", annualValue: 1500 },
  Texas: { exemption: "Full", annualValue: 6000 },
  Utah: { exemption: "Up to $283k", annualValue: 3000 },
  Vermont: { exemption: "Up to $10k", annualValue: 2000 },
  Virginia: { exemption: "Full", annualValue: 3500 },
  Washington: { exemption: "Partial", annualValue: 3000 },
  "West Virginia": { exemption: "Full", annualValue: 1500 },
  Wisconsin: { exemption: "Full", annualValue: 4500 },
  Wyoming: { exemption: "Full", annualValue: 2000 },
  "District of Columbia": { exemption: "Full", annualValue: 5000 },
};

/**
 * Chapter 35 DEA (Dependents Education Assistance)
 * Available for dependents of 100% P&T veterans. VA's monthly rate, effective
 * 2026-10-01; VA changes it every October 1.
 */
const CHAPTER_35_DEA = {
  monthlyBenefit: 1621,
  maxMonths: 36,
  totalValue: 1621 * 36, // per eligible dependent
  effectiveText: "October 1, 2026",
};

/**
 * Average life expectancy data
 */
const LIFE_EXPECTANCY = 85; // Used for projection endpoint

/**
 * COLA (Cost of Living Adjustment) estimate
 */
const ESTIMATED_COLA_RATE = 0.025; // 2.5% annual increase

/**
 * Calculate monthly VA pay based on rating and dependents
 * Rates come from the single source of truth (vaPayRatesHistorical.js),
 * which handles the 30%+ dependent threshold and per-child additions.
 */
const calculateMonthlyPay = (rating, hasSpouse, numChildren) => {
  const { year } = getCurrentYearRates();
  const result = getHistoricalRate(year, rating, {
    married: hasSpouse,
    childrenUnder18: numChildren,
  });
  return result.monthly || 0;
};

/**
 * Looks up the real minimum combined-rating threshold for a state's property
 * tax exemption from the shared, verified State Benefit Hunter dataset
 * (src/data/states/*.json), instead of assuming every state requires 100%
 * (e.g. Oregon's threshold is 40%, per ORS 307.250).
 */
const getPropertyTaxMinRating = (stateName) => {
  const entries = stateBenefits.filter(
    (b) => b.state === stateName && b.category === "Property Tax",
  );
  if (entries.length === 0) return 100;
  return Math.min(...entries.map((e) => e.requirements?.minRating ?? 100));
};

/**
 * Calculate lifetime value with COLA
 */
const calculateLifetimeValue = (
  currentAge,
  rating,
  hasSpouse,
  numChildren,
  state,
) => {
  const yearsRemaining = Math.max(0, LIFE_EXPECTANCY - currentAge);
  const monthlyPay = calculateMonthlyPay(rating, hasSpouse, numChildren);

  // Calculate VA Pay with COLA compounding
  let totalVAPay = 0;
  let currentAnnualPay = monthlyPay * 12;
  const yearlyPayments = [];

  for (let year = 0; year < yearsRemaining; year++) {
    totalVAPay += currentAnnualPay;
    yearlyPayments.push({
      year: currentAge + year,
      vaPay: totalVAPay,
      annualPay: currentAnnualPay,
    });
    currentAnnualPay *= 1 + ESTIMATED_COLA_RATE; // Apply COLA
  }

  // Property Tax Exemption - eligibility varies by state, not universally 100%
  let propertyTaxSavings = 0;
  if (
    state &&
    STATE_PROPERTY_TAX_EXEMPTIONS[state] &&
    rating >= getPropertyTaxMinRating(state)
  ) {
    propertyTaxSavings =
      STATE_PROPERTY_TAX_EXEMPTIONS[state].annualValue * yearsRemaining;
  }

  // Chapter 35 DEA (100% P&T only)
  let educationValue = 0;
  const eligibleDependents = numChildren + (hasSpouse ? 1 : 0);
  if (rating === 100) {
    educationValue = CHAPTER_35_DEA.totalValue * eligibleDependents;
  }

  return {
    yearsRemaining,
    monthlyPay,
    annualPay: monthlyPay * 12,
    totalVAPay: Math.round(totalVAPay),
    propertyTaxSavings: Math.round(propertyTaxSavings),
    educationValue: Math.round(educationValue),
    grandTotal: Math.round(totalVAPay + propertyTaxSavings + educationValue),
    yearlyPayments,
  };
};

// Load the veteran's combined rating from their saved profile, if any.
// Returns true when a rating was found and applied.
function loadRatingFromProfile(setRating) {
  const savedRatings = getMyRatings();
  if (savedRatings && savedRatings.length > 0) {
    const result = calculateVARating(savedRatings);
    setRating(result.combinedRating);
    return true;
  }
  return false;
}

// Load state/spouse/dependents defaults from the saved veteran profile
// instead of always defaulting to Texas/married/2 kids regardless of what
// the veteran actually saved in My Packet.
function loadDependentDefaultsFromProfile({
  setState,
  setHasSpouse,
  setNumChildren,
}) {
  const profile = getVeteranProfile();

  if (profile.state) {
    const stateCode = String(profile.state).toUpperCase();
    const match = stateBenefits.find((b) => b.stateCode === stateCode);
    if (match?.state && STATE_PROPERTY_TAX_EXEMPTIONS[match.state]) {
      setState(match.state);
    }
  }

  if (profile.maritalStatus) {
    setHasSpouse(/married/i.test(String(profile.maritalStatus)));
  }

  if (profile.numberOfDependents !== undefined) {
    const count = Number(profile.numberOfDependents);
    if (!Number.isNaN(count) && count >= 0) {
      setNumChildren(count);
    }
  } else if (Array.isArray(profile.dependentChildren)) {
    setNumChildren(profile.dependentChildren.length);
  }
}

// Animate the big total counter up to its target value; returns the
// interval cleanup function for use as a useEffect return value.
function animateTotalCounter(target, { setAnimatedTotal, setShowBreakdown }) {
  const duration = 2000; // 2 seconds
  const steps = 60;
  const stepValue = target / steps;
  let current = 0;
  let step = 0;

  const timer = setInterval(() => {
    step++;
    current = Math.min(stepValue * step, target);
    setAnimatedTotal(Math.round(current));

    if (step >= steps) {
      clearInterval(timer);
      setShowBreakdown(true);
    }
  }, duration / steps);

  return () => clearInterval(timer);
}

// Build the (age, value) points used to plot the value growth chart
export function buildChartData(calculation, currentAge) {
  const yearsToShow = Math.min(calculation.yearsRemaining, 50);
  const propertyPerYear =
    calculation.yearsRemaining > 0
      ? calculation.propertyTaxSavings / calculation.yearsRemaining
      : 0;
  const steps = [];
  for (let i = 0; i < yearsToShow; i += 5) steps.push(i);
  steps.push(yearsToShow);

  // The value after i years is the VA pay of the first i years plus that
  // share of the property tax savings, so the last point is the full total.
  return steps.map((i) => ({
    age: currentAge + i,
    value: Math.round(
      (i === 0 ? 0 : calculation.yearlyPayments[i - 1].vaPay) +
        propertyPerYear * i,
    ),
  }));
}

// Generate the SVG path "d" attribute for the value growth line/area
function buildChartPath(chartData, chartWidth, chartHeight, padding) {
  if (chartData.length < 2) return "";

  const maxValue = Math.max(...chartData.map((d) => d.value));
  const minAge = chartData[0].age;
  const maxAge = chartData[chartData.length - 1].age;

  const xScale = (age) =>
    padding + ((age - minAge) / (maxAge - minAge)) * (chartWidth - padding * 2);
  const yScale = (value) =>
    chartHeight - padding - (value / maxValue) * (chartHeight - padding * 2);

  const pathPoints = chartData.map(
    (d) => `${xScale(d.age)},${yScale(d.value)}`,
  );
  return `M ${pathPoints.join(" L ")}`;
}

// Modal header with title, badge, bug report link, and close button
const DashboardHeader = ({ onClose, onReportBug }) => {
  const closeLabel = useCloseLabel();
  return (
    <div className="bg-gradient-to-r from-yellow-500 via-amber-500 to-yellow-600 text-white px-6 py-6 relative overflow-hidden flex-shrink-0">
      <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -translate-y-16 translate-x-16"></div>
      <div className="absolute bottom-0 left-0 w-24 h-24 bg-white/5 rounded-full translate-y-12 -translate-x-12"></div>

      <HeaderCloseSlot
        className="relative"
        close={
          <button
            type="button"
            onClick={onClose}
            className="grid h-11 w-11 shrink-0 place-items-center text-black hover:bg-black/10 rounded-lg transition-colors"
            aria-label={closeLabel}
          >
            <svg
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        }
      >
        <div className="flex min-w-0 items-center gap-4">
          <div className="w-14 h-14 shrink-0 bg-white/20 backdrop-blur rounded-xl flex items-center justify-center">
            <span className="text-3xl">💰</span>
          </div>
          <div className="min-w-0">
            <h2
              id="million-dollar-dashboard-title"
              className="text-2xl sm:text-3xl font-bold text-black"
            >
              Million Dollar Dashboard{" "}
              <span className="px-1.5 py-0.5 bg-amber-600 text-white text-[10px] font-bold rounded align-middle">
                BETA
              </span>
            </h2>
            <p className="text-yellow-800 text-sm sm:text-base mt-1">
              Lifetime Value Financial Projector
            </p>
          </div>
        </div>
        {onReportBug && (
          <ReportBugLink
            onClick={onReportBug}
            variant="dark"
            moduleName="Million Dollar Dashboard"
          />
        )}
      </HeaderCloseSlot>
    </div>
  );
};

// The big animated lifetime-value total
const TheBigNumber = ({ animatedTotal, currentAge }) => (
  <div className="text-center py-8">
    <p className="text-gray-400 text-lg mb-2">
      Your Claim&apos;s Total Lifetime Value
    </p>
    <div className="relative">
      <h1 className="text-[length:min(3.75rem,12vw)] leading-none md:text-[length:min(6rem,calc((100vw-4rem)/7.3))] [overflow-wrap:anywhere] font-black text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 via-amber-300 to-yellow-500">
        {formatWholeDollars(animatedTotal)}
      </h1>
      <div className="absolute inset-0 bg-gradient-to-r from-yellow-400/20 via-transparent to-yellow-400/20 blur-3xl -z-10"></div>
    </div>
    <p className="text-gray-500 text-sm mt-4">
      *Projected value from age {currentAge} to {LIFE_EXPECTANCY} with{" "}
      {(ESTIMATED_COLA_RATE * 100).toFixed(1)}% annual COLA
    </p>
  </div>
);

// Current Age input field
const AgeInputField = ({ ageInputValue, setAgeInputValue, setCurrentAge }) => (
  <div>
    <label
      htmlFor="mdd-current-age"
      className="block text-sm text-gray-400 mb-1"
    >
      Current Age
    </label>
    <input
      id="mdd-current-age"
      type="number"
      value={ageInputValue}
      onChange={(e) => {
        setAgeInputValue(e.target.value);
        const val = Number.parseInt(e.target.value);
        if (!Number.isNaN(val) && val >= 18 && val <= 80) {
          setCurrentAge(val);
        }
      }}
      onBlur={(e) => {
        const val = Number.parseInt(e.target.value);
        if (Number.isNaN(val) || val < 18 || val > 80) {
          setAgeInputValue("40");
          setCurrentAge(40);
        } else {
          setAgeInputValue(val.toString());
          setCurrentAge(val);
        }
      }}
      min="18"
      max="80"
      className="w-full p-3 bg-gray-700 border border-gray-600 rounded-xl text-white text-center text-lg font-bold"
    />
  </div>
);

// VA Rating % range slider, with a "Load" button when saved ratings exist
const RatingRangeField = ({ rating, setRating, handleLoadMyRatings }) => (
  <div className="col-span-2 md:col-span-1">
    <div className="flex justify-between items-center mb-1">
      <label htmlFor="mdd-va-rating" className="block text-sm text-gray-400">
        VA Rating %
      </label>
      {hasMyRatings() && (
        <button
          type="button"
          onClick={handleLoadMyRatings}
          className="text-xs px-2 py-0.5 bg-green-600 hover:bg-green-700 text-white rounded transition-colors"
          aria-label="Load from your saved ratings"
        >
          📊 Load
        </button>
      )}
    </div>
    <input
      id="mdd-va-rating"
      type="range"
      min="0"
      max="100"
      step="10"
      value={rating}
      onChange={(e) => setRating(Number.parseInt(e.target.value))}
      className="w-full min-h-[44px]"
    />
    <div className="text-center text-2xl font-bold text-white mt-2">
      {rating}%
    </div>
    <BilateralIssuesSummary />
  </div>
);

// State dropdown select (for property tax exemption lookup)
const StateSelectField = ({ state, setState }) => (
  <div className="col-span-2">
    <label htmlFor="mdd-state" className="block text-sm text-gray-400 mb-1">
      State (for Property Tax)
    </label>
    <select
      id="mdd-state"
      value={state}
      onChange={(e) => setState(e.target.value)}
      className="w-full p-3 bg-gray-700 border border-gray-600 rounded-xl text-white"
    >
      {Object.keys(STATE_PROPERTY_TAX_EXEMPTIONS)
        .sort((a, b) => a.localeCompare(b))
        .map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
    </select>
  </div>
);

// Spouse yes/no toggle
const SpouseToggleField = ({ hasSpouse, setHasSpouse }) => (
  <div>
    {/* eslint-disable-next-line jsx-a11y/label-has-associated-control */}
    <label className="block text-sm text-gray-400 mb-1">Spouse?</label>
    <button
      type="button"
      onClick={() => setHasSpouse(!hasSpouse)}
      className={`w-full p-3 rounded-xl font-bold transition-all ${
        hasSpouse
          ? "bg-green-600 text-white"
          : "bg-gray-700 text-gray-400 border border-gray-600"
      }`}
    >
      {hasSpouse ? "✓ Yes" : "No"}
    </button>
  </div>
);

// Number of children input
const ChildrenInputField = ({ numChildren, setNumChildren }) => (
  <div>
    <label htmlFor="mdd-children" className="block text-sm text-gray-400 mb-1">
      # Children
    </label>
    <input
      id="mdd-children"
      type="number"
      value={numChildren}
      onChange={(e) =>
        setNumChildren(
          Math.max(0, Math.min(10, Number.parseInt(e.target.value) || 0)),
        )
      }
      className="w-full p-3 bg-gray-700 border border-gray-600 rounded-xl text-white text-center text-lg font-bold"
    />
  </div>
);

// Permanent & Total (P&T) yes/no toggle
const PermanentTotalToggleField = ({
  isPermanentTotal,
  setIsPermanentTotal,
}) => (
  <div>
    {/* eslint-disable-next-line jsx-a11y/label-has-associated-control */}
    <label className="block text-sm text-gray-400 mb-1">P&T?</label>
    <button
      type="button"
      onClick={() => setIsPermanentTotal(!isPermanentTotal)}
      className={`w-full p-3 rounded-xl font-bold transition-all ${
        isPermanentTotal
          ? "bg-green-600 text-white"
          : "bg-gray-700 text-gray-400 border border-gray-600"
      }`}
    >
      {isPermanentTotal ? "✓ P&T" : "No"}
    </button>
  </div>
);

// The full "Your Profile" input controls card
const ProfileInputControls = ({
  ageInputValue,
  setAgeInputValue,
  setCurrentAge,
  rating,
  setRating,
  handleLoadMyRatings,
  state,
  setState,
  hasSpouse,
  setHasSpouse,
  numChildren,
  setNumChildren,
  isPermanentTotal,
  setIsPermanentTotal,
}) => (
  <div className="bg-gray-800/50 rounded-2xl p-6 border border-gray-700">
    <h3 className="text-lg font-bold text-white mb-4">📊 Your Profile</h3>

    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      <AgeInputField
        ageInputValue={ageInputValue}
        setAgeInputValue={setAgeInputValue}
        setCurrentAge={setCurrentAge}
      />
      <RatingRangeField
        rating={rating}
        setRating={setRating}
        handleLoadMyRatings={handleLoadMyRatings}
      />
      <StateSelectField state={state} setState={setState} />
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
      <SpouseToggleField hasSpouse={hasSpouse} setHasSpouse={setHasSpouse} />
      <ChildrenInputField
        numChildren={numChildren}
        setNumChildren={setNumChildren}
      />
      <PermanentTotalToggleField
        isPermanentTotal={isPermanentTotal}
        setIsPermanentTotal={setIsPermanentTotal}
      />
    </div>
  </div>
);

// Faint dashed reference grid lines behind the value growth line
const ChartGridLines = ({ chartWidth, chartHeight, padding }) => (
  <>
    {[0, 0.25, 0.5, 0.75, 1].map((pct) => (
      <line
        key={pct}
        x1={padding}
        y1={chartHeight - padding - pct * (chartHeight - padding * 2)}
        x2={chartWidth - padding}
        y2={chartHeight - padding - pct * (chartHeight - padding * 2)}
        stroke="#374151"
        strokeDasharray="4"
      />
    ))}
  </>
);

// Age-labeled data point markers along the value growth line
const ChartDataPoints = ({ chartData, chartWidth, chartHeight, padding }) => (
  <>
    {chartData.map((d) => {
      const maxValue = Math.max(...chartData.map((p) => p.value));
      const minAge = chartData[0].age;
      const maxAge = chartData[chartData.length - 1].age;
      const x =
        padding +
        ((d.age - minAge) / (maxAge - minAge)) * (chartWidth - padding * 2);
      const y =
        chartHeight -
        padding -
        (d.value / maxValue) * (chartHeight - padding * 2);

      return (
        <g key={d.age}>
          <circle cx={x} cy={y} r="4" fill="#fbbf24" />
          <text
            x={x}
            y={chartHeight - 10}
            textAnchor="middle"
            fill="#9ca3af"
            fontSize="10"
          >
            {d.age}
          </text>
        </g>
      );
    })}
  </>
);

// Gold gradient definitions used by the value line and area fill
const ChartGradients = () => (
  <defs>
    <linearGradient id="goldGradient" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stopColor="#f59e0b" />
      <stop offset="50%" stopColor="#fbbf24" />
      <stop offset="100%" stopColor="#f59e0b" />
    </linearGradient>
    <linearGradient id="goldGradientFill" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stopColor="#fbbf24" />
      <stop offset="100%" stopColor="#1f2937" />
    </linearGradient>
  </defs>
);

// Cumulative value growth SVG chart
const ValueGrowthChart = ({ chartData, chartWidth, chartHeight, padding }) => (
  <div className="bg-gray-800/50 rounded-2xl p-6 border border-gray-700">
    <h3 className="text-lg font-bold text-white mb-4">
      📈 Cumulative Value Growth
    </h3>
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        className="w-full max-w-2xl mx-auto"
      >
        {/* Grid lines */}
        <ChartGridLines
          chartWidth={chartWidth}
          chartHeight={chartHeight}
          padding={padding}
        />

        {/* Value line */}
        <path
          d={buildChartPath(chartData, chartWidth, chartHeight, padding)}
          fill="none"
          stroke="url(#goldGradient)"
          strokeWidth="3"
          strokeLinecap="round"
        />

        {/* Area fill */}
        <path
          d={`${buildChartPath(chartData, chartWidth, chartHeight, padding)} L ${chartWidth - padding},${chartHeight - padding} L ${padding},${chartHeight - padding} Z`}
          fill="url(#goldGradientFill)"
          opacity="0.3"
        />

        {/* Data points */}
        <ChartDataPoints
          chartData={chartData}
          chartWidth={chartWidth}
          chartHeight={chartHeight}
          padding={padding}
        />

        {/* Gradients */}
        <ChartGradients />

        {/* Axis labels */}
        <text
          x={chartWidth / 2}
          y={chartHeight - 2}
          textAnchor="middle"
          fill="#9ca3af"
          fontSize="11"
        >
          Age
        </text>
      </svg>
    </div>
  </div>
);

// VA Disability Pay breakdown card
const VAPayCard = ({ calculation }) => (
  <div className="bg-gradient-to-br from-green-900/50 to-emerald-900/30 rounded-2xl p-6 border border-green-700/50">
    <div className="flex items-center gap-3 mb-4">
      <div className="bg-green-600 rounded-full p-2">
        <span className="text-2xl">💵</span>
      </div>
      <div>
        <h4 className="font-bold text-green-300">VA Disability Pay</h4>
        <p className="text-xs text-green-400/70">
          Monthly payments with 2.5% COLA
        </p>
      </div>
    </div>
    <p className="text-3xl font-black text-green-400">
      {formatMoney(calculation.totalVAPay)}
    </p>
    <p className="text-sm text-green-300/70 mt-2">
      {formatMoney(calculation.monthlyPay)}/mo × {calculation.yearsRemaining}{" "}
      years
    </p>
  </div>
);

// Property Tax Exemption breakdown card
const PropertyTaxCard = ({ rating, state, calculation }) => {
  const minRating = getPropertyTaxMinRating(state);
  const isEligible = rating >= minRating && calculation.propertyTaxSavings > 0;

  return (
    <div
      className={`rounded-2xl p-6 border ${
        isEligible
          ? "bg-gradient-to-br from-blue-900/50 to-indigo-900/30 border-blue-700/50"
          : "bg-gray-800/30 border-gray-700/50 opacity-50"
      }`}
    >
      <div className="flex items-center gap-3 mb-4">
        <div
          className={`rounded-full p-2 ${isEligible ? "bg-blue-600" : "bg-gray-600"}`}
        >
          <span className="text-2xl">🏠</span>
        </div>
        <div>
          <h4
            className={`font-bold ${isEligible ? "text-blue-300" : "text-gray-400"}`}
          >
            Property Tax Exemption
          </h4>
          <p
            className={`text-xs ${isEligible ? "text-blue-400/70" : "text-gray-500"}`}
          >
            {state}: {STATE_PROPERTY_TAX_EXEMPTIONS[state]?.exemption || "N/A"}
          </p>
        </div>
      </div>
      <p
        className={`text-3xl font-black ${isEligible ? "text-blue-400" : "text-gray-500"}`}
      >
        {formatMoney(calculation.propertyTaxSavings)}
      </p>
      {!isEligible && (
        <p className="text-xs text-gray-500 mt-2">
          *Requires {minRating}%+ rating in {state}
        </p>
      )}
    </div>
  );
};

// Chapter 35 DEA Education breakdown card
const EducationCard = ({
  rating,
  hasSpouse,
  numChildren,
  calculation,
  dependentsCount,
}) => (
  <div
    className={`rounded-2xl p-6 border ${
      rating === 100 && (hasSpouse || numChildren > 0)
        ? "bg-gradient-to-br from-purple-900/50 to-violet-900/30 border-purple-700/50"
        : "bg-gray-800/30 border-gray-700/50 opacity-50"
    }`}
  >
    <div className="flex items-center gap-3 mb-4">
      <div
        className={`rounded-full p-2 ${rating === 100 ? "bg-purple-600" : "bg-gray-600"}`}
      >
        <span className="text-2xl">🎓</span>
      </div>
      <div>
        <h4
          className={`font-bold ${rating === 100 ? "text-purple-300" : "text-gray-400"}`}
        >
          Chapter 35 DEA Education
        </h4>
        <p
          className={`text-xs ${rating === 100 ? "text-purple-400/70" : "text-gray-500"}`}
        >
          For spouse & children (100% P&T)
        </p>
      </div>
    </div>
    <p
      className={`text-3xl font-black ${rating === 100 ? "text-purple-400" : "text-gray-500"}`}
    >
      {formatMoney(calculation.educationValue)}
    </p>
    <p
      className={`text-sm mt-2 ${rating === 100 ? "text-purple-300/70" : "text-gray-500"}`}
    >
      {hasSpouse || numChildren > 0
        ? `${formatMoney(CHAPTER_35_DEA.monthlyBenefit)}/mo × ${CHAPTER_35_DEA.maxMonths} months = ${formatMoney(CHAPTER_35_DEA.totalValue)} × ${dependentsCount} dependents (VA rate effective ${CHAPTER_35_DEA.effectiveText})`
        : "Add dependents to qualify"}
    </p>
    <p
      className={`text-xs mt-2 ${rating === 100 ? "text-purple-300/70" : "text-gray-500"}`}
    >
      This is VA's full-time rate. 36 months applies to someone who first used
      DEA on or after August 1, 2018; before that it is up to 45 months (38
      U.S.C. § 3511).
    </p>
  </div>
);

// CHAMPVA Healthcare breakdown card
const HealthcareCard = ({ rating, hasSpouse, numChildren }) => (
  <div
    className={`rounded-2xl p-6 border ${
      rating === 100 && (hasSpouse || numChildren > 0)
        ? "bg-gradient-to-br from-red-900/50 to-rose-900/30 border-red-700/50"
        : "bg-gray-800/30 border-gray-700/50 opacity-50"
    }`}
  >
    <div className="flex items-center gap-3 mb-4">
      <div
        className={`rounded-full p-2 ${rating === 100 ? "bg-red-600" : "bg-gray-600"}`}
      >
        <span className="text-2xl">🏥</span>
      </div>
      <div>
        <h4
          className={`font-bold ${rating === 100 ? "text-red-300" : "text-gray-400"}`}
        >
          CHAMPVA Healthcare
        </h4>
        <p
          className={`text-xs ${rating === 100 ? "text-red-400/70" : "text-gray-500"}`}
        >
          Health coverage for the family
        </p>
      </div>
    </div>
    <p
      className={`text-lg font-bold ${rating === 100 ? "text-red-400" : "text-gray-500"}`}
    >
      Not counted in the total
    </p>
    <p
      className={`text-sm mt-2 ${rating === 100 ? "text-red-300/70" : "text-gray-500"}`}
    >
      CHAMPVA covers the spouse and dependent children of a veteran rated
      permanently and totally disabled (100%) from a service-connected
      disability, if they aren&apos;t eligible for TRICARE. Anyone eligible for
      Medicare needs Parts A and B. VA shares the cost: a yearly deductible of
      $50 per person, up to $100 per family, then a 25% cost share. No dollar
      value is added here.
    </p>
  </div>
);

// The four benefit breakdown cards, shown once the counter animation completes
const BreakdownCards = ({
  showBreakdown,
  calculation,
  rating,
  state,
  hasSpouse,
  numChildren,
  dependentsCount,
}) => {
  if (!showBreakdown) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-[repeat(auto-fit,minmax(min(100%,max(18rem,40%)),1fr))] gap-4">
      <VAPayCard calculation={calculation} />
      <PropertyTaxCard
        rating={rating}
        state={state}
        calculation={calculation}
      />
      <EducationCard
        rating={rating}
        hasSpouse={hasSpouse}
        numChildren={numChildren}
        calculation={calculation}
        dependentsCount={dependentsCount}
      />
      <HealthcareCard
        rating={rating}
        hasSpouse={hasSpouse}
        numChildren={numChildren}
      />
    </div>
  );
};

// Motivational framing statement
const MotivationalMessage = () => (
  <div className="bg-gradient-to-r from-amber-900/30 via-yellow-900/30 to-amber-900/30 rounded-2xl p-6 border border-amber-700/50 text-center">
    <p className="text-xl text-amber-200 font-semibold mb-2">
      &quot;You aren&apos;t fighting for pocket change.&quot;
    </p>
    <p className="text-amber-300/70">
      You&apos;re fighting for your family&apos;s{" "}
      <span className="font-bold text-amber-200">generational wealth</span>.
    </p>
  </div>
);

// Notice that SMC/CRSC/CRDP aren't calculated here, with an SMC-S hint
const SMCNotIncludedNotice = ({ smcSCheck }) => (
  <div className="bg-gray-800/50 rounded-2xl p-6 border border-gray-700">
    <h3 className="text-lg font-bold text-white mb-2">
      ℹ️ Not included: SMC, CRSC &amp; CRDP
    </h3>
    <p className="text-sm text-gray-400">
      Special Monthly Compensation (SMC), Combat-Related Special Compensation
      (CRSC), and Concurrent Retirement and Disability Pay (CRDP) are not
      calculated in this projection. If you are a military retiree or have
      severe disabilities (housebound, aid and attendance, loss of use), your
      actual benefits may differ - speak with a VSO about your specific
      situation.
    </p>
    {smcSCheck.potentiallyEligible && (
      <p className="text-sm text-amber-300 mt-3">
        Your saved ratings show a single 100% disability plus additional
        separate ratings that combine to 60% or more. You may qualify for SMC-S
        (statutory housebound, 38 U.S.C. § 1114(s)) - ask a VSO to review your
        ratings.
      </p>
    )}
  </div>
);

// Educational-estimate disclaimer
const DashboardDisclaimer = () => (
  <div className="bg-gray-800/30 rounded-xl p-4 text-center space-y-2">
    <RateTableNotice />
    <p className="text-xs text-gray-500">
      ⚠️ These are estimates for educational purposes only. Actual values depend
      on individual circumstances, VA policy changes, state laws, and other
      factors. COLA rates vary annually. Consult a financial advisor for
      personal planning. Property tax exemptions vary by state and locality.
    </p>
    <p className="text-xs text-gray-500 mt-2">
      <strong>Note:</strong> This calculator shows base VA compensation rates.
      Veterans receiving Special Monthly Compensation (SMC) at any level (SMC-K,
      SMC-L, SMC-S, etc.) will have higher lifetime values not reflected here.
    </p>
  </div>
);

// Contextual "did this open your eyes" support CTA
const SupportCTA = () => (
  <div className="bg-gradient-to-r from-emerald-900/40 to-teal-900/40 rounded-2xl p-6 border border-emerald-700/50">
    <div className="flex items-center gap-4">
      <img
        src="/images/Anth.jpg"
        alt="Anthony - Vet-Rate Developer"
        className="w-14 h-14 rounded-full object-cover border-2 border-emerald-500 shadow-lg flex-shrink-0"
      />
      <div className="flex-1">
        <p className="text-emerald-200 font-semibold mb-1">
          💚 Did this open your eyes?
        </p>
        <p className="text-emerald-300/70 text-sm">
          Most vets never see these numbers. This calculator took months to
          build - property tax data for all 50 states, COLA projections,
          education benefits. Help keep it free for every veteran who needs to
          see their true worth.
        </p>
      </div>
    </div>
  </div>
);

// Luna's Treat Fund CTA, shown after the total has been viewed
const LunaTreatFund = ({ animatedTotal, grandTotal }) => {
  if (animatedTotal <= 0) return null;

  return (
    <div className="luna-treat-fund mx-auto max-w-sm">
      <div className="bg-gradient-to-br from-purple-600 to-purple-800 rounded-xl shadow-2xl p-4 border-2 border-purple-400">
        <div className="flex items-start gap-3">
          <img
            src="/images/ReadyForHerCloseup.jpg"
            alt="Luna, Chief Treat Officer"
            className="w-16 h-16 rounded-full border-2 border-purple-300 object-cover flex-shrink-0"
          />
          <div className="flex-1">
            <p className="text-purple-100 text-sm font-semibold mb-1">
              Luna&apos;s Treat Fund 🐾
            </p>
            <p className="text-purple-200 text-xs leading-relaxed mb-2">
              Saved {formatWholeDollars(grandTotal)}? That&apos;s a LOT of
              treats! Help keep this tool free (and Luna fed).
            </p>
            <a
              href="https://buymeacoffee.com/anthonyjohnson"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold rounded-lg transition-colors"
            >
              🍪 Buy Luna a Treat
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

// Encapsulates all the Million Dollar Dashboard's input/animation state,
// load handlers, and derived calculations, so the component body stays
// focused on composing the extracted section components.
function useMillionDollarDashboardState() {
  // Input state
  const [currentAge, setCurrentAge] = useState(40);
  const [ageInputValue, setAgeInputValue] = useState("40");
  const [rating, setRating] = useState(100);
  const [hasSpouse, setHasSpouse] = useState(true);
  const [numChildren, setNumChildren] = useState(2);
  const [state, setState] = useState("Texas");
  const [isPermanentTotal, setIsPermanentTotal] = useState(true);

  // Animation state
  const [animatedTotal, setAnimatedTotal] = useState(0);
  const [showBreakdown, setShowBreakdown] = useState(false);

  // SMC-S statutory housebound check from saved ratings (38 U.S.C. § 1114(s))
  const [smcSCheck] = useState(() => checkSMCSHousebound(getMyRatings()));

  // Auto-load rating and dependent/state defaults from veteranProfile on mount
  useEffect(() => {
    loadRatingFromProfile(setRating);
    loadDependentDefaultsFromProfile({
      setState,
      setHasSpouse,
      setNumChildren,
    });
  }, []);

  // Manual load handler
  const handleLoadMyRatings = () => {
    const savedRatings = getMyRatings();
    if (savedRatings && savedRatings.length > 0) {
      const result = calculateVARating(savedRatings);
      setRating(result.combinedRating);
    } else {
      alert(
        "No saved ratings found. Use Secondary Scout to import your VA ratings first.",
      );
    }
  };

  // Calculate values
  const calculation = useMemo(
    () =>
      calculateLifetimeValue(currentAge, rating, hasSpouse, numChildren, state),
    [currentAge, rating, hasSpouse, numChildren, state],
  );

  // Animate the total counter
  useEffect(
    () =>
      animateTotalCounter(calculation.grandTotal, {
        setAnimatedTotal,
        setShowBreakdown,
      }),
    [calculation.grandTotal],
  );

  // Generate chart data points
  const chartData = useMemo(
    () => buildChartData(calculation, currentAge),
    [calculation, currentAge],
  );

  // Chapter 35 DEA eligible dependents for the education value display
  const dependentsCount = hasSpouse ? numChildren + 1 : numChildren;

  return {
    currentAge,
    ageInputValue,
    setAgeInputValue,
    setCurrentAge,
    rating,
    setRating,
    hasSpouse,
    setHasSpouse,
    numChildren,
    setNumChildren,
    state,
    setState,
    isPermanentTotal,
    setIsPermanentTotal,
    animatedTotal,
    showBreakdown,
    smcSCheck,
    handleLoadMyRatings,
    calculation,
    chartData,
    dependentsCount,
  };
}

export default function MillionDollarDashboard({ onClose, onReportBug }) {
  const d = useMillionDollarDashboardState();

  // SVG Chart dimensions
  const chartWidth = 600;
  const chartHeight = 200;
  const padding = 40;

  return (
    <ResponsiveModal
      isOpen
      onClose={onClose}
      size="xl"
      labelledBy="million-dollar-dashboard-title"
      className="!bg-gray-900"
      header={<DashboardHeader onClose={onClose} onReportBug={onReportBug} />}
    >
      {/* Content - Scrollable */}
      <div className="space-y-6">
        <TheBigNumber
          animatedTotal={d.animatedTotal}
          currentAge={d.currentAge}
        />

        <ProfileInputControls
          ageInputValue={d.ageInputValue}
          setAgeInputValue={d.setAgeInputValue}
          setCurrentAge={d.setCurrentAge}
          rating={d.rating}
          setRating={d.setRating}
          handleLoadMyRatings={d.handleLoadMyRatings}
          state={d.state}
          setState={d.setState}
          hasSpouse={d.hasSpouse}
          setHasSpouse={d.setHasSpouse}
          numChildren={d.numChildren}
          setNumChildren={d.setNumChildren}
          isPermanentTotal={d.isPermanentTotal}
          setIsPermanentTotal={d.setIsPermanentTotal}
        />

        <ValueGrowthChart
          chartData={d.chartData}
          chartWidth={chartWidth}
          chartHeight={chartHeight}
          padding={padding}
        />

        <BreakdownCards
          showBreakdown={d.showBreakdown}
          calculation={d.calculation}
          rating={d.rating}
          state={d.state}
          hasSpouse={d.hasSpouse}
          numChildren={d.numChildren}
          dependentsCount={d.dependentsCount}
        />

        <MotivationalMessage />

        <SMCNotIncludedNotice smcSCheck={d.smcSCheck} />

        <DashboardDisclaimer />

        <SupportCTA />

        {/* Luna's Treat Fund - shows after viewing total */}
        <LunaTreatFund
          animatedTotal={d.animatedTotal}
          grandTotal={d.calculation.grandTotal}
        />
      </div>
    </ResponsiveModal>
  );
}
