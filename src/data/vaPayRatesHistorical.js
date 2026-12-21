/**
 * VA disability compensation tables, 2018 to the newest table VA has published.
 *
 * Each year holds VA's own published rows, one per dependent mix (veteran
 * alone, with spouse, with 1 child, with a spouse and 2 parents, and so on),
 * plus the three amounts VA adds on top: each child under 18 after the first,
 * each child over 18 in school, and a spouse who needs Aid and Attendance.
 * The year key is VA's name for the table: 2027 rates are effective
 * December 1, 2026 (see effectiveDate).
 *
 * The figures are written by scripts/generate-va-rates.mjs from
 * src/__tests__/fixtures/va-rates-2018-2027.json, which was read from va.gov's
 * current and past-rates pages. Do not edit them by hand: add the new year to
 * that file and run the script. Tests compare every cell with it.
 * 2017 and earlier are not on va.gov, so the table cannot go further back.
 */

import {
  EFFECTIVE_DATE_FUTURE_YEARS,
  parseExplicitDate,
} from "../utils/dateUtils";
// BEGIN GENERATED: VA pay tables
export const VA_PAY_RATES_HISTORICAL = {
  2018: {
    colaIncrease: 2,
    effectiveDate: "2017-12-01",
    rates: {
      solo: {
        0: 0,
        10: 136.24,
        20: 269.3,
        30: 417.15,
        40: 600.9,
        50: 855.41,
        60: 1083.52,
        70: 1365.48,
        80: 1587.25,
        90: 1783.68,
        100: 2973.86,
      },
      spouse: {
        30: 466.15,
        40: 666.9,
        50: 937.41,
        60: 1182.52,
        70: 1481.48,
        80: 1719.25,
        90: 1932.68,
        100: 3139.67,
      },
      spouse_parents1: {
        30: 505.15,
        40: 719.9,
        50: 1003.41,
        60: 1261.52,
        70: 1574.48,
        80: 1825.25,
        90: 2051.68,
        100: 3272.73,
      },
      spouse_parents2: {
        30: 544.15,
        40: 772.9,
        50: 1069.41,
        60: 1340.52,
        70: 1667.48,
        80: 1931.25,
        90: 2170.68,
        100: 3405.79,
      },
      parents1: {
        30: 456.15,
        40: 653.9,
        50: 921.41,
        60: 1162.52,
        70: 1458.48,
        80: 1693.25,
        90: 1902.68,
        100: 3106.92,
      },
      parents2: {
        30: 495.15,
        40: 706.9,
        50: 987.41,
        60: 1241.52,
        70: 1551.48,
        80: 1799.25,
        90: 2021.68,
        100: 3239.98,
      },
      child: {
        30: 450.15,
        40: 644.9,
        50: 910.41,
        60: 1149.52,
        70: 1442.48,
        80: 1675.25,
        90: 1882.68,
        100: 3084.75,
      },
      child_spouse: {
        30: 503.15,
        40: 714.9,
        50: 998.41,
        60: 1255.52,
        70: 1566.48,
        80: 1816.25,
        90: 2041.68,
        100: 3261.1,
      },
      child_spouse_parents1: {
        30: 542.15,
        40: 767.9,
        50: 1064.41,
        60: 1334.52,
        70: 1659.48,
        80: 1922.25,
        90: 2160.68,
        100: 3394.16,
      },
      child_spouse_parents2: {
        30: 581.15,
        40: 820.9,
        50: 1130.41,
        60: 1413.52,
        70: 1752.48,
        80: 2028.25,
        90: 2279.68,
        100: 3527.22,
      },
      child_parents1: {
        30: 489.15,
        40: 697.9,
        50: 976.41,
        60: 1228.52,
        70: 1535.48,
        80: 1781.25,
        90: 2001.68,
        100: 3217.81,
      },
      child_parents2: {
        30: 528.15,
        40: 750.9,
        50: 1042.41,
        60: 1307.52,
        70: 1628.48,
        80: 1887.25,
        90: 2120.68,
        100: 3350.87,
      },
      additionalChildUnder18: {
        30: 24,
        40: 32,
        50: 41,
        60: 49,
        70: 57,
        80: 65,
        90: 74,
        100: 82.38,
      },
      additionalChildSchool: {
        30: 79,
        40: 106,
        50: 133,
        60: 159,
        70: 186,
        80: 212,
        90: 239,
        100: 266.13,
      },
      spouseAidAttendance: {
        30: 46,
        40: 61,
        50: 76,
        60: 91,
        70: 106,
        80: 122,
        90: 137,
        100: 152.06,
      },
    },
  },
  2019: {
    colaIncrease: 2.8,
    effectiveDate: "2018-12-01",
    rates: {
      solo: {
        0: 0,
        10: 140.05,
        20: 276.84,
        30: 428.83,
        40: 617.73,
        50: 879.36,
        60: 1113.86,
        70: 1403.71,
        80: 1631.69,
        90: 1833.62,
        100: 3057.13,
      },
      spouse: {
        30: 479.83,
        40: 685.73,
        50: 964.36,
        60: 1215.86,
        70: 1522.71,
        80: 1767.69,
        90: 1986.62,
        100: 3227.58,
      },
      spouse_parents1: {
        30: 520.83,
        40: 739.73,
        50: 1032.36,
        60: 1297.86,
        70: 1617.71,
        80: 1876.69,
        90: 2109.62,
        100: 3364.37,
      },
      spouse_parents2: {
        30: 561.83,
        40: 793.73,
        50: 1100.36,
        60: 1379.86,
        70: 1712.71,
        80: 1985.69,
        90: 2232.62,
        100: 3501.16,
      },
      parents1: {
        30: 469.83,
        40: 671.73,
        50: 947.36,
        60: 1195.86,
        70: 1498.71,
        80: 1740.69,
        90: 1956.62,
        100: 3193.92,
      },
      parents2: {
        30: 510.83,
        40: 725.73,
        50: 1015.36,
        60: 1277.86,
        70: 1593.71,
        80: 1849.69,
        90: 2079.62,
        100: 3330.71,
      },
      child: {
        30: 462.83,
        40: 662.73,
        50: 935.36,
        60: 1181.86,
        70: 1482.71,
        80: 1722.69,
        90: 1935.62,
        100: 3171.12,
      },
      child_spouse: {
        30: 516.83,
        40: 735.73,
        50: 1026.36,
        60: 1290.86,
        70: 1609.71,
        80: 1867.69,
        90: 2098.62,
        100: 3352.41,
      },
      child_spouse_parents1: {
        30: 557.83,
        40: 789.73,
        50: 1094.36,
        60: 1372.86,
        70: 1704.71,
        80: 1976.69,
        90: 2221.62,
        100: 3489.2,
      },
      child_spouse_parents2: {
        30: 598.83,
        40: 843.73,
        50: 1162.36,
        60: 1454.86,
        70: 1799.71,
        80: 2085.69,
        90: 2344.62,
        100: 3625.99,
      },
      child_parents1: {
        30: 503.83,
        40: 716.73,
        50: 1003.36,
        60: 1263.86,
        70: 1577.71,
        80: 1940.69,
        90: 2181.62,
        100: 3444.7,
      },
      child_parents2: {
        30: 544.83,
        40: 770.73,
        50: 1071.36,
        60: 1345.86,
        70: 1672.71,
        80: 1849.69,
        90: 2079.62,
        100: 3330.71,
      },
      additionalChildUnder18: {
        30: 25,
        40: 33,
        50: 42,
        60: 50,
        70: 59,
        80: 67,
        90: 76,
        100: 84.69,
      },
      additionalChildSchool: {
        30: 82,
        40: 109,
        50: 136,
        60: 164,
        70: 191,
        80: 218,
        90: 246,
        100: 273.58,
      },
      spouseAidAttendance: {
        30: 47,
        40: 62,
        50: 78,
        60: 94,
        70: 109,
        80: 125,
        90: 141,
        100: 156.32,
      },
    },
  },
  2020: {
    colaIncrease: 1.6,
    effectiveDate: "2019-12-01",
    rates: {
      solo: {
        0: 0,
        10: 142.29,
        20: 281.27,
        30: 435.69,
        40: 627.61,
        50: 893.43,
        60: 1131.68,
        70: 1426.17,
        80: 1657.8,
        90: 1862.96,
        100: 3106.04,
      },
      spouse: {
        30: 486.69,
        40: 696.61,
        50: 979.43,
        60: 1234.68,
        70: 1547.17,
        80: 1795.8,
        90: 2017.96,
        100: 3279.22,
      },
      spouse_parents1: {
        30: 527.69,
        40: 751.61,
        50: 1048.43,
        60: 1317.68,
        70: 1644.17,
        80: 1906.8,
        90: 2142.96,
        100: 3418.2,
      },
      spouse_parents2: {
        30: 568.69,
        40: 806.61,
        50: 1117.43,
        60: 1400.68,
        70: 1741.17,
        80: 2017.8,
        90: 2267.96,
        100: 3557.18,
      },
      parents1: {
        30: 476.69,
        40: 682.61,
        50: 962.43,
        60: 1214.68,
        70: 1523.17,
        80: 1768.8,
        90: 1987.96,
        100: 3245.02,
      },
      parents2: {
        30: 517.69,
        40: 737.61,
        50: 1031.43,
        60: 1297.68,
        70: 1620.17,
        80: 1879.8,
        90: 2112.96,
        100: 3384,
      },
      child: {
        30: 469.69,
        40: 673.61,
        50: 950.43,
        60: 1200.68,
        70: 1507.17,
        80: 1749.8,
        90: 1966.96,
        100: 3221.85,
      },
      child_spouse: {
        30: 525.69,
        40: 747.61,
        50: 1043.43,
        60: 1311.68,
        70: 1636.17,
        80: 1897.8,
        90: 2132.96,
        100: 3406.04,
      },
      child_spouse_parents1: {
        30: 566.69,
        40: 802.61,
        50: 1112.43,
        60: 1394.68,
        70: 1733.17,
        80: 2008.8,
        90: 2257.96,
        100: 3545.02,
      },
      child_spouse_parents2: {
        30: 607.69,
        40: 857.61,
        50: 1181.43,
        60: 1477.68,
        70: 1830.17,
        80: 2119.8,
        90: 2382.96,
        100: 3684,
      },
      child_parents1: {
        30: 510.69,
        40: 728.61,
        50: 1019.43,
        60: 1283.68,
        70: 1604.17,
        80: 1860.8,
        90: 2091.96,
        100: 3360.83,
      },
      child_parents2: {
        30: 551.69,
        40: 783.61,
        50: 1088.43,
        60: 1366.68,
        70: 1701.17,
        80: 1971.8,
        90: 2216.96,
        100: 3499.81,
      },
      additionalChildUnder18: {
        30: 25,
        40: 34,
        50: 43,
        60: 51,
        70: 60,
        80: 68,
        90: 77,
        100: 86.05,
      },
      additionalChildSchool: {
        30: 83,
        40: 111,
        50: 138,
        60: 166,
        70: 194,
        80: 222,
        90: 250,
        100: 277.96,
      },
      spouseAidAttendance: {
        30: 48,
        40: 63,
        50: 80,
        60: 96,
        70: 111,
        80: 127,
        90: 143,
        100: 158.82,
      },
    },
  },
  2021: {
    colaIncrease: 1.3,
    effectiveDate: "2020-12-01",
    rates: {
      solo: {
        0: 0,
        10: 144.14,
        20: 284.93,
        30: 441.35,
        40: 635.77,
        50: 905.04,
        60: 1146.39,
        70: 1444.71,
        80: 1679.35,
        90: 1887.18,
        100: 3146.42,
      },
      spouse: {
        30: 493.35,
        40: 705.77,
        50: 992.04,
        60: 1251.39,
        70: 1566.71,
        80: 1819.35,
        90: 2044.18,
        100: 3321.85,
      },
      spouse_parents1: {
        30: 535.35,
        40: 761.77,
        50: 1062.04,
        60: 1335.39,
        70: 1664.71,
        80: 1931.35,
        90: 2170.18,
        100: 3462.64,
      },
      spouse_parents2: {
        30: 577.35,
        40: 817.77,
        50: 1132.04,
        60: 1419.39,
        70: 1762.71,
        80: 2043.45,
        90: 2296.18,
        100: 3603.43,
      },
      parents1: {
        30: 483.35,
        40: 691.77,
        50: 975.04,
        60: 1230.39,
        70: 1542.71,
        80: 1791.35,
        90: 2013.18,
        100: 3287.21,
      },
      parents2: {
        30: 525.35,
        40: 747.77,
        50: 1045.04,
        60: 1314.39,
        70: 1640.71,
        80: 1903.35,
        90: 2139.18,
        100: 3428,
      },
      child: {
        30: 476.35,
        40: 681.77,
        50: 963.04,
        60: 1216.39,
        70: 1526.71,
        80: 1772.35,
        90: 1992.18,
        100: 3263.74,
      },
      child_spouse: {
        30: 532.35,
        40: 756.77,
        50: 1056.04,
        60: 1328.39,
        70: 1656.71,
        80: 1922.35,
        90: 2160.18,
        100: 3450.32,
      },
      child_spouse_parents1: {
        30: 574.35,
        40: 812.77,
        50: 1126.04,
        60: 1412.39,
        70: 1754.71,
        80: 2034.35,
        90: 2286.18,
        100: 3591.11,
      },
      child_spouse_parents2: {
        30: 616.35,
        40: 868.77,
        50: 1196.04,
        60: 1496.39,
        70: 1852.71,
        80: 2146.35,
        90: 2412.18,
        100: 3731.9,
      },
      child_parents1: {
        30: 518.35,
        40: 737.77,
        50: 1033.04,
        60: 1300.39,
        70: 1624.71,
        80: 1884.35,
        90: 2118.18,
        100: 3404.53,
      },
      child_parents2: {
        30: 560.35,
        40: 793.77,
        50: 1103.04,
        60: 1384.39,
        70: 1722.71,
        80: 1996.35,
        90: 2244.18,
        100: 3545.32,
      },
      additionalChildUnder18: {
        30: 26,
        40: 34,
        50: 43,
        60: 52,
        70: 61,
        80: 69,
        90: 78,
        100: 87.17,
      },
      additionalChildSchool: {
        30: 84,
        40: 112,
        50: 140,
        60: 168,
        70: 197,
        80: 225,
        90: 253,
        100: 281.57,
      },
      spouseAidAttendance: {
        30: 48,
        40: 64,
        50: 81,
        60: 96,
        70: 113,
        80: 129,
        90: 145,
        100: 160.89,
      },
    },
  },
  2022: {
    colaIncrease: 5.9,
    effectiveDate: "2021-12-01",
    rates: {
      solo: {
        0: 0,
        10: 152.64,
        20: 301.74,
        30: 467.39,
        40: 673.28,
        50: 958.44,
        60: 1214.03,
        70: 1529.95,
        80: 1778.43,
        90: 1998.52,
        100: 3332.06,
      },
      spouse: {
        30: 522.39,
        40: 747.28,
        50: 1050.44,
        60: 1325.03,
        70: 1659.95,
        80: 1926.43,
        90: 2165.52,
        100: 3517.84,
      },
      spouse_parents1: {
        30: 566.39,
        40: 806.28,
        50: 1124.44,
        60: 1414.03,
        70: 1763.95,
        80: 2045.43,
        90: 2299.52,
        100: 3666.94,
      },
      spouse_parents2: {
        30: 610.39,
        40: 865.28,
        50: 1198.44,
        60: 1503.03,
        70: 1867.95,
        80: 2164.43,
        90: 2433.52,
        100: 3816.04,
      },
      parents1: {
        30: 511.39,
        40: 732.28,
        50: 1032.44,
        60: 1303.03,
        70: 1633.95,
        80: 1897.43,
        90: 2132.52,
        100: 3481.16,
      },
      parents2: {
        30: 555.39,
        40: 791.28,
        50: 1106.44,
        60: 1392.03,
        70: 1737.95,
        80: 2016.43,
        90: 2266.52,
        100: 3630.26,
      },
      child: {
        30: 504.39,
        40: 722.28,
        50: 1020.44,
        60: 1288.03,
        70: 1615.95,
        80: 1877.43,
        90: 2109.52,
        100: 3456.3,
      },
      child_spouse: {
        30: 563.39,
        40: 801.28,
        50: 1118.44,
        60: 1407.03,
        70: 1754.95,
        80: 2035.43,
        90: 2287.52,
        100: 3653.89,
      },
      child_spouse_parents1: {
        30: 607.39,
        40: 860.28,
        50: 1192.44,
        60: 1496.03,
        70: 1858.95,
        80: 2154.43,
        90: 2421.52,
        100: 3802.99,
      },
      child_spouse_parents2: {
        30: 651.39,
        40: 919.28,
        50: 1266.44,
        60: 1585.03,
        70: 1962.95,
        80: 2273.43,
        90: 2555.52,
        100: 3952.09,
      },
      child_parents1: {
        30: 548.39,
        40: 781.28,
        50: 1094.44,
        60: 1377.03,
        70: 1719.95,
        80: 1996.43,
        90: 2243.52,
        100: 3605.4,
      },
      child_parents2: {
        30: 592.39,
        40: 840.28,
        50: 1168.44,
        60: 1466.03,
        70: 1823.95,
        80: 2115.43,
        90: 2377.52,
        100: 3754.5,
      },
      additionalChildUnder18: {
        30: 27,
        40: 36,
        50: 46,
        60: 55,
        70: 64,
        80: 73,
        90: 83,
        100: 92.31,
      },
      additionalChildSchool: {
        30: 89,
        40: 119,
        50: 149,
        60: 178,
        70: 208,
        80: 238,
        90: 268,
        100: 298.18,
      },
      spouseAidAttendance: {
        30: 51,
        40: 68,
        50: 86,
        60: 102,
        70: 119,
        80: 136,
        90: 153,
        100: 170.38,
      },
    },
  },
  2023: {
    colaIncrease: 8.7,
    effectiveDate: "2022-12-01",
    rates: {
      solo: {
        0: 0,
        10: 165.92,
        20: 327.99,
        30: 508.05,
        40: 731.86,
        50: 1041.82,
        60: 1319.65,
        70: 1663.06,
        80: 1933.15,
        90: 2172.39,
        100: 3621.95,
      },
      spouse: {
        30: 568.05,
        40: 811.86,
        50: 1141.82,
        60: 1440.65,
        70: 1804.06,
        80: 2094.15,
        90: 2353.39,
        100: 3823.89,
      },
      spouse_parents1: {
        30: 616.05,
        40: 875.86,
        50: 1222.82,
        60: 1537.65,
        70: 1917.06,
        80: 2223.15,
        90: 2498.39,
        100: 3985.96,
      },
      spouse_parents2: {
        30: 664.05,
        40: 939.86,
        50: 1303.82,
        60: 1634.65,
        70: 2030.06,
        80: 2353.15,
        90: 2643.39,
        100: 4148.03,
      },
      parents1: {
        30: 556.05,
        40: 795.86,
        50: 1122.82,
        60: 1416.65,
        70: 1776.06,
        80: 2062.15,
        90: 2317.39,
        100: 3784.02,
      },
      parents2: {
        30: 604.05,
        40: 859.86,
        50: 1203.82,
        60: 1513.65,
        70: 1889.06,
        80: 2191.15,
        90: 2462.39,
        100: 3946.09,
      },
      child: {
        30: 548.05,
        40: 785.86,
        50: 1108.82,
        60: 1400.65,
        70: 1757.06,
        80: 2041.15,
        90: 2293.39,
        100: 3757,
      },
      child_spouse: {
        30: 612.05,
        40: 870.86,
        50: 1215.82,
        60: 1528.65,
        70: 1907.06,
        80: 2212.15,
        90: 2486.39,
        100: 3971.78,
      },
      child_spouse_parents1: {
        30: 660.05,
        40: 934.86,
        50: 1296.82,
        60: 1625.65,
        70: 2020.06,
        80: 2341.15,
        90: 2631.39,
        100: 4133.85,
      },
      child_spouse_parents2: {
        30: 708.05,
        40: 998.86,
        50: 1377.82,
        60: 1722.65,
        70: 2133.06,
        80: 2470.15,
        90: 2776.39,
        100: 4295.92,
      },
      child_parents1: {
        30: 596.05,
        40: 849.86,
        50: 1189.82,
        60: 1497.65,
        70: 1870.06,
        80: 2170.15,
        90: 2438.39,
        100: 3919.07,
      },
      child_parents2: {
        30: 644.05,
        40: 913.86,
        50: 1270.82,
        60: 1594.65,
        70: 1983.06,
        80: 2299.15,
        90: 2583.39,
        100: 4081.14,
      },
      additionalChildUnder18: {
        30: 30,
        40: 40,
        50: 50,
        60: 60,
        70: 70,
        80: 80,
        90: 90,
        100: 100.34,
      },
      additionalChildSchool: {
        30: 97,
        40: 129,
        50: 162,
        60: 194,
        70: 226,
        80: 259,
        90: 291,
        100: 324.12,
      },
      spouseAidAttendance: {
        30: 56,
        40: 74,
        50: 93,
        60: 111,
        70: 130,
        80: 148,
        90: 167,
        100: 185.21,
      },
    },
  },
  2024: {
    colaIncrease: 3.2,
    effectiveDate: "2023-12-01",
    rates: {
      solo: {
        0: 0,
        10: 171.23,
        20: 338.49,
        30: 524.31,
        40: 755.28,
        50: 1075.16,
        60: 1361.88,
        70: 1716.28,
        80: 1995.01,
        90: 2241.91,
        100: 3737.85,
      },
      spouse: {
        30: 586.31,
        40: 838.28,
        50: 1179.16,
        60: 1486.88,
        70: 1861.28,
        80: 2161.01,
        90: 2428.91,
        100: 3946.25,
      },
      spouse_parents1: {
        30: 636.31,
        40: 904.28,
        50: 1262.16,
        60: 1586.88,
        70: 1978.28,
        80: 2294.01,
        90: 2578.91,
        100: 4113.51,
      },
      spouse_parents2: {
        30: 686.31,
        40: 970.28,
        50: 1345.16,
        60: 1686.88,
        70: 2095.28,
        80: 2427.01,
        90: 2728.91,
        100: 4280.77,
      },
      parents1: {
        30: 574.31,
        40: 821.28,
        50: 1158.16,
        60: 1461.88,
        70: 1833.28,
        80: 2128.01,
        90: 2391.91,
        100: 3905.11,
      },
      parents2: {
        30: 624.31,
        40: 887.28,
        50: 1241.16,
        60: 1561.88,
        70: 1950.28,
        80: 2261.01,
        90: 2541.91,
        100: 4072.37,
      },
      child: {
        30: 565.31,
        40: 810.28,
        50: 1144.16,
        60: 1444.88,
        70: 1813.28,
        80: 2106.01,
        90: 2366.91,
        100: 3877.22,
      },
      child_spouse: {
        30: 632.31,
        40: 899.28,
        50: 1255.16,
        60: 1577.88,
        70: 1968.28,
        80: 2283.01,
        90: 2565.91,
        100: 4098.87,
      },
      child_spouse_parents1: {
        30: 682.31,
        40: 965.28,
        50: 1338.16,
        60: 1677.88,
        70: 2085.28,
        80: 2416.01,
        90: 2715.91,
        100: 4266.13,
      },
      child_spouse_parents2: {
        30: 732.31,
        40: 1031.28,
        50: 1421.16,
        60: 1777.88,
        70: 2202.28,
        80: 2549.01,
        90: 2865.91,
        100: 4433.39,
      },
      child_parents1: {
        30: 615.31,
        40: 876.28,
        50: 1227.16,
        60: 1544.88,
        70: 1930.28,
        80: 2239.01,
        90: 2516.91,
        100: 4044.48,
      },
      child_parents2: {
        30: 665.31,
        40: 942.28,
        50: 1310.16,
        60: 1644.88,
        70: 2047.28,
        80: 2372.01,
        90: 2666.91,
        100: 4211.74,
      },
      additionalChildUnder18: {
        30: 31,
        40: 41,
        50: 51,
        60: 62,
        70: 72,
        80: 82,
        90: 93,
        100: 103.55,
      },
      additionalChildSchool: {
        30: 100,
        40: 133,
        50: 167,
        60: 200,
        70: 234,
        80: 267,
        90: 301,
        100: 334.49,
      },
      spouseAidAttendance: {
        30: 57,
        40: 76,
        50: 95,
        60: 114,
        70: 134,
        80: 153,
        90: 172,
        100: 191.14,
      },
    },
  },
  2025: {
    colaIncrease: 2.5,
    effectiveDate: "2024-12-01",
    rates: {
      solo: {
        0: 0,
        10: 175.51,
        20: 346.95,
        30: 537.42,
        40: 774.16,
        50: 1102.04,
        60: 1395.93,
        70: 1759.19,
        80: 2044.89,
        90: 2297.96,
        100: 3831.3,
      },
      spouse: {
        30: 601.42,
        40: 859.16,
        50: 1208.04,
        60: 1523.93,
        70: 1908.19,
        80: 2214.89,
        90: 2489.96,
        100: 4044.91,
      },
      spouse_parents1: {
        30: 652.42,
        40: 927.16,
        50: 1293.04,
        60: 1625.93,
        70: 2028.19,
        80: 2351.89,
        90: 2643.96,
        100: 4216.35,
      },
      spouse_parents2: {
        30: 703.42,
        40: 995.16,
        50: 1378.04,
        60: 1727.93,
        70: 2148.19,
        80: 2488.89,
        90: 2797.96,
        100: 4387.79,
      },
      parents1: {
        30: 588.42,
        40: 842.16,
        50: 1187.04,
        60: 1497.93,
        70: 1879.19,
        80: 2181.89,
        90: 2451.96,
        100: 4002.74,
      },
      parents2: {
        30: 639.42,
        40: 910.16,
        50: 1272.04,
        60: 1599.93,
        70: 1999.19,
        80: 2318.89,
        90: 2605.96,
        100: 4174.18,
      },
      child: {
        30: 579.42,
        40: 831.16,
        50: 1173.04,
        60: 1480.93,
        70: 1858.19,
        80: 2158.89,
        90: 2425.96,
        100: 3974.15,
      },
      child_spouse: {
        30: 648.42,
        40: 922.16,
        50: 1287.04,
        60: 1617.93,
        70: 2018.19,
        80: 2340.89,
        90: 2630.96,
        100: 4201.35,
      },
      child_spouse_parents1: {
        30: 699.42,
        40: 990.16,
        50: 1372.04,
        60: 1719.93,
        70: 2138.19,
        80: 2477.89,
        90: 2784.96,
        100: 4372.79,
      },
      child_spouse_parents2: {
        30: 750.42,
        40: 1058.16,
        50: 1457.04,
        60: 1821.93,
        70: 2258.19,
        80: 2614.89,
        90: 2938.96,
        100: 4544.23,
      },
      child_parents1: {
        30: 630.42,
        40: 899.16,
        50: 1258.04,
        60: 1582.93,
        70: 1978.19,
        80: 2295.89,
        90: 2579.96,
        100: 4145.59,
      },
      child_parents2: {
        30: 681.42,
        40: 967.16,
        50: 1343.04,
        60: 1684.93,
        70: 2098.19,
        80: 2432.89,
        90: 2733.96,
        100: 4317.03,
      },
      additionalChildUnder18: {
        30: 31,
        40: 42,
        50: 53,
        60: 63,
        70: 74,
        80: 84,
        90: 95,
        100: 106.14,
      },
      additionalChildSchool: {
        30: 102,
        40: 137,
        50: 171,
        60: 205,
        70: 239,
        80: 274,
        90: 308,
        100: 342.85,
      },
      spouseAidAttendance: {
        30: 58,
        40: 78,
        50: 98,
        60: 117,
        70: 137,
        80: 157,
        90: 176,
        100: 195.92,
      },
    },
  },
  2026: {
    colaIncrease: 2.8,
    effectiveDate: "2025-12-01",
    rates: {
      solo: {
        0: 0,
        10: 180.42,
        20: 356.66,
        30: 552.47,
        40: 795.84,
        50: 1132.9,
        60: 1435.02,
        70: 1808.45,
        80: 2102.15,
        90: 2362.3,
        100: 3938.58,
      },
      spouse: {
        30: 617.47,
        40: 882.84,
        50: 1241.9,
        60: 1566.02,
        70: 1961.45,
        80: 2277.15,
        90: 2559.3,
        100: 4158.17,
      },
      spouse_parents1: {
        30: 669.47,
        40: 952.84,
        50: 1329.9,
        60: 1671.02,
        70: 2084.45,
        80: 2417.15,
        90: 2717.3,
        100: 4334.41,
      },
      spouse_parents2: {
        30: 721.47,
        40: 1022.84,
        50: 1417.9,
        60: 1776.02,
        70: 2207.45,
        80: 2557.15,
        90: 2875.3,
        100: 4510.65,
      },
      parents1: {
        30: 604.47,
        40: 865.84,
        50: 1220.9,
        60: 1540.02,
        70: 1931.45,
        80: 2242.15,
        90: 2520.3,
        100: 4114.82,
      },
      parents2: {
        30: 656.47,
        40: 935.84,
        50: 1308.9,
        60: 1645.02,
        70: 2054.45,
        80: 2382.15,
        90: 2678.3,
        100: 4291.06,
      },
      child: {
        30: 596.47,
        40: 853.84,
        50: 1205.9,
        60: 1523.02,
        70: 1910.45,
        80: 2219.15,
        90: 2494.3,
        100: 4085.43,
      },
      child_spouse: {
        30: 666.47,
        40: 947.84,
        50: 1322.9,
        60: 1663.02,
        70: 2074.45,
        80: 2406.15,
        90: 2704.3,
        100: 4318.99,
      },
      child_spouse_parents1: {
        30: 718.47,
        40: 1017.84,
        50: 1410.9,
        60: 1768.02,
        70: 2197.45,
        80: 2546.15,
        90: 2862.3,
        100: 4495.23,
      },
      child_spouse_parents2: {
        30: 770.47,
        40: 1087.84,
        50: 1498.9,
        60: 1873.02,
        70: 2320.45,
        80: 2686.15,
        90: 3020.3,
        100: 4671.47,
      },
      child_parents1: {
        30: 648.47,
        40: 923.84,
        50: 1293.9,
        60: 1628.02,
        70: 2033.45,
        80: 2359.15,
        90: 2652.3,
        100: 4261.67,
      },
      child_parents2: {
        30: 700.47,
        40: 993.84,
        50: 1381.9,
        60: 1733.02,
        70: 2156.45,
        80: 2499.15,
        90: 2810.3,
        100: 4437.91,
      },
      additionalChildUnder18: {
        30: 32,
        40: 43,
        50: 54,
        60: 65,
        70: 76,
        80: 87,
        90: 98,
        100: 109.11,
      },
      additionalChildSchool: {
        30: 105,
        40: 140,
        50: 176,
        60: 211,
        70: 246,
        80: 281,
        90: 317,
        100: 352.45,
      },
      spouseAidAttendance: {
        30: 61,
        40: 81,
        50: 101,
        60: 121,
        70: 141,
        80: 161,
        90: 181,
        100: 201.41,
      },
    },
  },
  2027: {
    colaIncrease: 3.6,
    effectiveDate: "2026-12-01",
    rates: {
      solo: {
        0: 0,
        10: 186.92,
        20: 369.5,
        30: 572.36,
        40: 824.49,
        50: 1173.68,
        60: 1486.68,
        70: 1873.55,
        80: 2177.83,
        90: 2447.34,
        100: 4080.37,
      },
      spouse: {
        30: 640.36,
        40: 915.49,
        50: 1286.68,
        60: 1622.68,
        70: 2032.55,
        80: 2359.83,
        90: 2651.34,
        100: 4307.87,
      },
      spouse_parents1: {
        30: 694.36,
        40: 988.49,
        50: 1377.68,
        60: 1731.68,
        70: 2159.55,
        80: 2505.83,
        90: 2815.34,
        100: 4490.45,
      },
      spouse_parents2: {
        30: 748.36,
        40: 1061.49,
        50: 1468.68,
        60: 1840.68,
        70: 2286.55,
        80: 2651.83,
        90: 2979.34,
        100: 4673.03,
      },
      parents1: {
        30: 626.36,
        40: 897.49,
        50: 1264.68,
        60: 1595.68,
        70: 2000.55,
        80: 2323.83,
        90: 2611.34,
        100: 4262.95,
      },
      parents2: {
        30: 680.36,
        40: 970.49,
        50: 1355.68,
        60: 1704.68,
        70: 2127.55,
        80: 2469.83,
        90: 2775.34,
        100: 4445.53,
      },
      child: {
        30: 617.36,
        40: 884.49,
        50: 1249.68,
        60: 1577.68,
        70: 1979.55,
        80: 2298.83,
        90: 2583.34,
        100: 4232.51,
      },
      child_spouse: {
        30: 690.36,
        40: 981.49,
        50: 1370.68,
        60: 1722.68,
        70: 2148.55,
        80: 2492.83,
        90: 2801.34,
        100: 4474.47,
      },
      child_spouse_parents1: {
        30: 744.36,
        40: 1054.49,
        50: 1461.68,
        60: 1831.68,
        70: 2275.55,
        80: 2638.83,
        90: 2965.34,
        100: 4657.05,
      },
      child_spouse_parents2: {
        30: 798.36,
        40: 1127.49,
        50: 1552.68,
        60: 1940.68,
        70: 2402.55,
        80: 2784.83,
        90: 3129.34,
        100: 4839.63,
      },
      child_parents1: {
        30: 671.36,
        40: 957.49,
        50: 1340.68,
        60: 1686.68,
        70: 2106.55,
        80: 2444.83,
        90: 2747.34,
        100: 4415.09,
      },
      child_parents2: {
        30: 725.36,
        40: 1030.49,
        50: 1431.68,
        60: 1795.68,
        70: 2233.55,
        80: 2590.83,
        90: 2911.34,
        100: 4597.67,
      },
      additionalChildUnder18: {
        30: 33,
        40: 45,
        50: 56,
        60: 67,
        70: 79,
        80: 90,
        90: 101,
        100: 113.04,
      },
      additionalChildSchool: {
        30: 109,
        40: 146,
        50: 182,
        60: 219,
        70: 255,
        80: 292,
        90: 328,
        100: 365.14,
      },
      spouseAidAttendance: {
        30: 62,
        40: 83,
        50: 105,
        60: 125,
        70: 146,
        80: 166,
        90: 188,
        100: 208.66,
      },
    },
  },
};
// END GENERATED: VA pay tables

const sortedTableYears = () =>
  Object.keys(VA_PAY_RATES_HISTORICAL)
    .map(Number)
    .sort((a, b) => a - b);

/**
 * The table in force in a calendar month. VA's tables take effect on
 * December 1, so December belongs to the next year's table.
 */
export const rateYearForMonth = (year, monthIndex) =>
  monthIndex >= 11 ? year + 1 : year;

export const rateYearForDate = (date) =>
  rateYearForMonth(date.getFullYear(), date.getMonth());

// Dependent counts arrive from free-form UI input, so clamp them: a typo
// (e.g. "200" children) cannot produce an absurd payment figure.
const clampCount = (n) => Math.min(Math.max(Math.trunc(Number(n) || 0), 0), 20);

// Cents keep every sum exact; VA's figures have two decimals.
const toCents = (amount) => Math.round((Number(amount) || 0) * 100);
const fromCents = (cents) => cents / 100;

const EMPTY_BREAKDOWN = {
  baseRate: 0,
  spouseAddition: 0,
  spouseAidAttendanceAddition: 0,
  firstChildAddition: 0,
  childrenUnder18Addition: 0,
  childrenSchoolAddition: 0,
  parentsAddition: 0,
};

// VA's row for a mix of spouse, one child under 18 and dependent parents.
const rowKeyFor = (married, hasChild, parents) => {
  const parts = [];
  if (hasChild) parts.push("child");
  if (married) parts.push("spouse");
  if (parents > 0) parts.push(`parents${parents}`);
  return parts.length > 0 ? parts.join("_") : "solo";
};

const payWithDependents = (rates, rating, solo, counts) => {
  const { married, spouseAidAttendance, under18, school, parents } = counts;
  const row = (key) => toCents(rates[key]?.[rating]);
  const spouseKey = rowKeyFor(married, false, 0);
  const childKey = rowKeyFor(married, under18 > 0, 0);
  const rowKey = rowKeyFor(married, under18 > 0, parents);
  const aidAttendance =
    married && spouseAidAttendance
      ? toCents(rates.spouseAidAttendance[rating])
      : 0;
  const moreUnder18 =
    Math.max(0, under18 - 1) * toCents(rates.additionalChildUnder18[rating]);
  const schoolChildren = school * toCents(rates.additionalChildSchool[rating]);

  return {
    rowKey,
    total: row(rowKey) + aidAttendance + moreUnder18 + schoolChildren,
    steps: {
      spouseAddition: fromCents(row(spouseKey) - solo),
      spouseAidAttendanceAddition: fromCents(aidAttendance),
      firstChildAddition: fromCents(row(childKey) - row(spouseKey)),
      childrenUnder18Addition: fromCents(moreUnder18),
      childrenSchoolAddition: fromCents(schoolChildren),
      parentsAddition: fromCents(row(rowKey) - row(childKey)),
    },
  };
};

/**
 * The one place a monthly payment is worked out.
 *
 * Takes VA's row for the veteran's mix (spouse, one child under 18, number of
 * dependent parents) and adds what VA adds on top of the row: each child under
 * 18 after the first, every school child (18 to 23), and a spouse's Aid and
 * Attendance. VA's table effective 12/1/19 (benefits.va.gov/compensation/
 * resources_comp01.asp, footnote 1) says: "Rates for each school child are
 * shown separately. They are not included with any other compensation rates.
 * All other entries on this chart reflecting a rate for children show the rate
 * payable for children under 18 or helpless." A veteran whose only child is a
 * school child gets the row without a child plus the school amount. That is
 * our reading of the footnote, not an example VA gives.
 * Below 30 percent nothing is added for dependents.
 *
 * `breakdown` splits the row into steps for display. Each step is the
 * difference between VA's rows, so the steps always add up to VA's row.
 *
 * @param {number} year - Table year (VA's name: 2027 rates take effect 2026-12-01)
 * @param {number} rating - Combined rating, a multiple of 10 from 0 to 100
 * @param {Object} dependents - married, spouseAidAttendance, childrenUnder18,
 *   childrenSchool, dependentParents
 * @returns {Object} monthly, annual, breakdown, rowKey and the table's dates
 */
export const getHistoricalRate = (year, rating, dependents = {}) => {
  const table = VA_PAY_RATES_HISTORICAL[year];
  if (!table) {
    return { error: `No data for year ${year}`, monthly: 0 };
  }
  const { rates } = table;
  const solo = toCents(rates.solo[rating]);
  const qualifiesForDependents = rating >= 30;
  const withDependents = qualifiesForDependents
    ? payWithDependents(rates, rating, solo, {
        married: Boolean(dependents.married),
        spouseAidAttendance: Boolean(dependents.spouseAidAttendance),
        under18: clampCount(dependents.childrenUnder18),
        school: clampCount(dependents.childrenSchool),
        parents: Math.min(clampCount(dependents.dependentParents), 2),
      })
    : { rowKey: "solo", total: solo, steps: {} };

  return {
    year,
    rating,
    monthly: fromCents(withDependents.total),
    annual: fromCents(withDependents.total * 12),
    breakdown: {
      ...EMPTY_BREAKDOWN,
      baseRate: fromCents(solo),
      ...withDependents.steps,
    },
    rowKey: withDependents.rowKey,
    qualifiesForDependents,
    colaIncrease: table.colaIncrease,
    effectiveDate: table.effectiveDate,
  };
};

/**
 * What one dependent adds to the veteran-alone rate at a rating, read from
 * VA's rows (for labels beside a dependent field). With several kinds of
 * dependent VA publishes one combined row, which getHistoricalRate uses.
 * Below 30 percent nothing is added.
 */
export const getDependentAmounts = (year, rating) => {
  const rates = VA_PAY_RATES_HISTORICAL[year]?.rates;
  if (!rates) return null;
  const qualifies = rating >= 30;
  if (!qualifies) {
    return {
      spouse: 0,
      spouseAidAttendance: 0,
      firstChild: 0,
      additionalChildUnder18: 0,
      childSchool: 0,
      parentOne: 0,
      parentTwo: 0,
    };
  }
  const solo = toCents(rates.solo[rating]);
  const over = (key) => fromCents(toCents(rates[key]?.[rating]) - solo);
  return {
    spouse: over("spouse"),
    spouseAidAttendance: rates.spouseAidAttendance[rating] ?? 0,
    firstChild: over("child"),
    additionalChildUnder18: rates.additionalChildUnder18[rating] ?? 0,
    childSchool: rates.additionalChildSchool[rating] ?? 0,
    parentOne: over("parents1"),
    parentTwo: over("parents2"),
  };
};

/**
 * The payment for one calendar month, from the table in force that month.
 * A month outside the tables uses the nearest table and says so.
 */
export const getRateForMonth = (year, monthIndex, rating, dependents = {}) => {
  const years = sortedTableYears();
  const wanted = rateYearForMonth(year, monthIndex);
  const used = Math.min(Math.max(wanted, years[0]), years.at(-1));
  return {
    ...getHistoricalRate(used, rating, dependents),
    usedNearestTable: used !== wanted,
  };
};

// A date means the calendar day it names where the veteran is: new Date()
// reads YYYY-MM-DD as midnight UTC (the day before in the Americas), moves
// February 30 to March 2, and reads a typed "3/4/48" as 2048. parseExplicitDate
// takes only the shapes the app itself produces and refuses a day that is not
// on the calendar. An effective date can be a few months ahead, so a two-digit
// year stays 20xx up to EFFECTIVE_DATE_FUTURE_YEARS ahead of `now` and is 19xx
// beyond that, as for a rating decision. Anything it does not read is an
// Invalid Date.
const readEffectiveDay = (value, now) =>
  parseExplicitDate(value, { futureYears: EFFECTIVE_DATE_FUTURE_YEARS, now });

const localIsoDay = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const parseDateInput = (value, now = new Date()) => {
  if (value instanceof Date) return value;
  const day = readEffectiveDay(value, now);
  if (!day) return new Date(Number.NaN);
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
};

/**
 * 38 CFR § 3.31: payment may not be made for any period before the first day of
 * the calendar month following the month in which the award became effective.
 * An effective date on the 1st also starts payment the next month.
 */
export const paymentStartDate = (effectiveDate) => {
  const date = parseDateInput(effectiveDate);
  return new Date(date.getFullYear(), date.getMonth() + 1, 1);
};

/**
 * Why an effective date cannot be used, or null. A date after today has no
 * months to count, so it is refused instead of silently adding nothing.
 */
export const effectiveDateProblem = (value, now = new Date()) => {
  if (!value) return null;
  const date = parseDateInput(value, now);
  if (Number.isNaN(date.getTime())) {
    return "That is not a date. Enter the effective date printed on your VA decision letter.";
  }
  if (date > new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
    return "That effective date has not happened yet, so no payments can be counted for it. Enter the effective date printed on your VA decision letter.";
  }
  return null;
};

/**
 * A reduction under 38 CFR § 3.105(e) takes effect on the last day of a month
 * (M21-1, Part X, Subpart ii, 4.B.2.a), so the lower rate is paid from the 1st
 * of a month: the date itself when it is typed as the 1st, otherwise the 1st of
 * the next month. § 3.31 covers original, supplemental and increased awards.
 */
const reductionStartDate = (effectiveDate) => {
  const date = parseDateInput(effectiveDate);
  return new Date(
    date.getFullYear(),
    date.getMonth() + (date.getDate() === 1 ? 0 : 1),
    1,
  );
};

const monthLabel = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

const buildPeriod = (period, month, rateYear) => {
  const shouldHavePaid = getHistoricalRate(
    rateYear,
    period.rating,
    period.dependents,
  );
  const actualMonthlyReceived =
    typeof period.actualMonthlyReceived === "number"
      ? period.actualMonthlyReceived
      : null;
  return {
    month: monthLabel(month),
    rating: period.rating,
    shouldHavePaid: shouldHavePaid.monthly,
    rateYear,
    dependents: period.dependents,
    actualMonthlyReceived,
    delta:
      actualMonthlyReceived === null
        ? null
        : Math.round((shouldHavePaid.monthly - actualMonthlyReceived) * 100) /
          100,
  };
};

/**
 * Analyze a veteran's rating history for potential underpayments. VA pays a
 * month at the start of the next one, so months run through the end of last
 * month and the current month is not counted.
 * @param {Array} ratingHistory - Array of { effectiveDate, rating, dependents }
 * @param {Date} now - Today (default: now)
 * @returns {Object} - Analysis result with potential underpayments
 */
export const analyzeRetroactivePay = (ratingHistory, now = new Date()) => {
  if (!ratingHistory || ratingHistory.length === 0) {
    return { periods: [], totalPotentialUnderpayment: 0 };
  }

  // A malformed effectiveDate would poison the sort and the month iteration
  // below (Invalid Date compares as NaN) - drop those entries up front.
  // A two-digit year is read once, against `now`, so everything below sees a
  // YYYY-MM-DD day.
  const validHistory = ratingHistory.flatMap((p) => {
    const date = p && parseDateInput(p.effectiveDate, now);
    return date && !Number.isNaN(date.getTime())
      ? [{ ...p, effectiveDate: localIsoDay(date) }]
      : [];
  });
  if (validHistory.length === 0) {
    return { periods: [], totalPotentialUnderpayment: 0 };
  }

  // Sort by date
  const sorted = [...validHistory].sort(
    (a, b) => parseDateInput(a.effectiveDate) - parseDateInput(b.effectiveDate),
  );

  const periods = [];
  let uncoveredBefore = 0;
  let uncoveredAfter = 0;
  const availableYears = sortedTableYears();
  const earliestAvailableYear = availableYears[0];
  const latestAvailableYear = availableYears.at(-1);
  const earliestRequestedDate = sorted[0].effectiveDate;

  const firstUnpaidMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOf = (period, previous) =>
    previous && period.rating < previous.rating
      ? reductionStartDate(period.effectiveDate)
      : paymentStartDate(period.effectiveDate);

  sorted.forEach((period, index) => {
    const startDate = startOf(period, sorted[index - 1]);
    const endDate =
      index < sorted.length - 1
        ? Math.min(startOf(sorted[index + 1], period), firstUnpaidMonth)
        : firstUnpaidMonth;

    // Each period is paid from the 1st of the month after its effective date
    // until the same day for the next entry, so no month counts twice.
    let currentDate = startDate;
    while (currentDate < endDate) {
      const year = currentDate.getFullYear();
      const month = currentDate.getMonth();
      const rateYear = rateYearForMonth(year, month);

      if (VA_PAY_RATES_HISTORICAL[rateYear]) {
        periods.push(buildPeriod(period, currentDate, rateYear));
      } else if (rateYear < earliestAvailableYear) {
        uncoveredBefore += 1;
      } else {
        uncoveredAfter += 1;
      }

      // Move to next month
      currentDate = new Date(year, month + 1, 1);
    }
  });

  const uncoveredMonths = uncoveredBefore + uncoveredAfter;
  return {
    periods,
    summary: generatePaySummary(periods),
    totalMonths: periods.length,
    countedThroughMonth: monthLabel(
      new Date(
        firstUnpaidMonth.getFullYear(),
        firstUnpaidMonth.getMonth() - 1,
        1,
      ),
    ),
    uncoveredMonths,
    uncoveredBefore,
    uncoveredAfter,
    earliestAvailableYear,
    latestAvailableYear,
    latestTableEffectiveDate:
      VA_PAY_RATES_HISTORICAL[latestAvailableYear].effectiveDate,
    earliestRequestedDate,
    hasCoverageGap: uncoveredMonths > 0,
  };
};

/**
 * Generate a summary of pay analysis
 */
const generatePaySummary = (periods) => {
  const byYear = {};

  periods.forEach((p) => {
    const year = p.month.slice(0, 4);
    if (!byYear[year]) {
      byYear[year] = {
        months: 0,
        totalShouldPaid: 0,
        totalActuallyReceived: 0,
        totalDelta: 0,
        hasActualData: false,
      };
    }
    byYear[year].months++;
    byYear[year].totalShouldPaid += p.shouldHavePaid;
    if (p.actualMonthlyReceived !== null) {
      byYear[year].hasActualData = true;
      byYear[year].totalActuallyReceived += p.actualMonthlyReceived;
      byYear[year].totalDelta += p.delta;
    }
  });

  return Object.entries(byYear).map(([year, data]) => ({
    year,
    months: data.months,
    totalShouldPaid: Math.round(data.totalShouldPaid * 100) / 100,
    totalActuallyReceived: data.hasActualData
      ? Math.round(data.totalActuallyReceived * 100) / 100
      : null,
    totalDelta: data.hasActualData
      ? Math.round(data.totalDelta * 100) / 100
      : null,
  }));
};

/**
 * The table in force on a date: the newest table whose effective date has
 * passed, or the newest table there is.
 * @param {Date} now - Default: today
 * @returns {Object} year (VA's name for the table), rates, effectiveDate,
 *   colaIncrease, isLatest
 */
export const getCurrentYearRates = (now = new Date()) => {
  const wanted = rateYearForDate(now);
  const years = sortedTableYears();
  const year = [...years].reverse().find((y) => y <= wanted) ?? years[0];
  const table = VA_PAY_RATES_HISTORICAL[year];

  return {
    year,
    rates: table.rates,
    effectiveDate: table.effectiveDate,
    colaIncrease: table.colaIncrease,
    isLatest: year === years.at(-1),
  };
};

export const localIsoDate = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/**
 * Whether VA has probably published newer rates than the newest table here.
 * VA's tables take effect every December 1, so once that date after the
 * newest table's own arrives, a newer table should exist.
 * @param {Date} now - Default: today
 */
export const getRateTableFreshness = (now = new Date()) => {
  const newestYear = sortedTableYears().at(-1);
  const newestEffectiveDate = VA_PAY_RATES_HISTORICAL[newestYear].effectiveDate;
  const nextEffectiveDate = `${Number(newestEffectiveDate.slice(0, 4)) + 1}-12-01`;
  return {
    newestYear,
    newestEffectiveDate,
    nextEffectiveDate,
    newerRatesMayExist: localIsoDate(now) >= nextEffectiveDate,
  };
};

/**
 * Common Clear and Unmistakable Error (CUE) patterns
 */
export const CUE_PATTERNS = [
  {
    id: "bilateral_not_applied",
    name: "Bilateral Factor Not Applied",
    description:
      "VA failed to apply 10% bilateral factor when rating conditions affecting paired extremities",
    detection:
      "Check whether both arms or both legs each have a compensable rating. Any part of each limb counts (38 CFR § 4.26)",
    severity: "high",
  },
  {
    id: "wrong_diagnostic_code",
    name: "Wrong Diagnostic Code Used",
    description:
      "VA used a diagnostic code that results in a lower maximum rating than a more appropriate code",
    detection:
      "Compare your assigned DC against similar conditions with higher maximums",
    severity: "high",
  },
  {
    id: "effective_date_wrong",
    name: "Incorrect Effective Date",
    description:
      "VA used wrong effective date, missing earlier date when evidence supported condition",
    detection: "Review C-File for earliest medical evidence of condition",
    severity: "high",
  },
  {
    id: "secondary_missed",
    name: "Secondary Condition Not Considered",
    description:
      "VA failed to consider a condition as secondary to an already service-connected disability",
    detection:
      "Review medical records for conditions caused by or worsened by SC conditions",
    severity: "medium",
  },
  {
    id: "tdiu_not_considered",
    name: "TDIU Not Properly Considered",
    description:
      "VA failed to consider TDIU when veteran could not maintain substantial gainful employment",
    detection: "Review employment history and compare to combined rating",
    severity: "high",
  },
  {
    id: "pyramiding_applied_wrong",
    name: "Invalid Pyramiding Reduction",
    description:
      'VA incorrectly reduced ratings claiming "pyramiding" when conditions have distinct symptoms',
    detection:
      "Check if conditions were reduced despite affecting different functions",
    severity: "medium",
  },
];

export default VA_PAY_RATES_HISTORICAL;
