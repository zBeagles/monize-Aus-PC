/**
 * The generic baseline category catalog offered to every new user.
 *
 * These names are deliberately country-neutral: nothing here assumes a
 * particular tax system, benefit programme, or currency. Country-specific
 * additions (tax lines, state benefits, local charges) live in
 * `country-category-additions.ts` and are merged over this baseline by
 * `getDefaultCategories()`.
 *
 * The English names are the source of truth for the i18n catalog -- see
 * `default-category-i18n.ts` for how each name maps to a translation key.
 * Parents and subcategories are kept alphabetically sorted so the merged
 * output is stable regardless of which country overlay is applied.
 */

export interface DefaultCategoryDefinition {
  name: string;
  subcategories: string[];
  /**
   * Tax flags of a subcategory that differ from its parent's. A child inherits a
   * flag from its ancestors, so a parent must not carry the flags its children
   * set, and a subcategory without an entry carries neither flag.
   */
  subFlags?: Record<string, { taxExcluded: boolean; taxDeductible: boolean }>;
}

/** A complete catalog: the income, expense and transfer trees. */
export interface DefaultCategorySet {
  income: DefaultCategoryDefinition[];
  expense: DefaultCategoryDefinition[];
  transfer: DefaultCategoryDefinition[];
}

/**
 * The top-level categories of a super fund's own rows. The Super page reads
 * the role ones by these names until the owner chooses others, and the
 * earnings one is where statement and imported returns are filed.
 */
export const SUPER_CATEGORY_NAMES = {
  employer: "Super Contributions (SG)",
  salarySacrifice: "Super Contributions (Salary Sacrifice)",
  personalConcessional: "Super Contributions (Concessional)",
  nonConcessional: "Super Contributions (Non-concessional)",
  tax: "Contribution Tax",
  fees: "Super Fees",
  insurance: "Super Insurance",
  earnings: "Super Investment Returns",
} as const;

/**
 * The two parents the super categories sit under, one per type: a child takes
 * its parent's type, and no name may be used on both the income and expense
 * sides (the catalog test below). Shown as they are named here.
 */
export const SUPER_PARENT_NAMES = {
  income: "Superannuation (income)",
  expense: "Superannuation (expenses)",
} as const;

export const DEFAULT_INCOME_CATEGORIES: DefaultCategoryDefinition[] = [
  {
    name: "Investment Income",
    subcategories: [
      "Capital Gains",
      "Dividends",
      "Interest",
      "Tax-Exempt Interest",
    ],
    subFlags: {
      "Tax-Exempt Interest": { taxExcluded: true, taxDeductible: false },
    },
  },
  {
    name: "Investment Property Income",
    subcategories: ["Other", "Rent"],
  },
  {
    name: "Other Income",
    subcategories: [
      "Business Reimbursement",
      "Cashback",
      "Credit Card Reward",
      "Freelance",
      "Gifts Received",
      "Tax Refund",
    ],
  },
  { name: "Property Value Changes", subcategories: [] },
  {
    name: "Retirement Income",
    subcategories: ["Annuity", "Pension", "Retirement Account Withdrawal"],
  },
  {
    name: SUPER_PARENT_NAMES.income,
    subcategories: [
      "Government Co-contribution",
      "Super Contributions (Concessional)",
      "Super Contributions (Non-concessional)",
      "Super Contributions (Salary Sacrifice)",
      "Super Contributions (SG)",
      "Super Investment Returns",
    ],
    subFlags: {
      "Government Co-contribution": { taxExcluded: true, taxDeductible: false },
      "Super Contributions (Concessional)": {
        taxExcluded: true,
        taxDeductible: false,
      },
      "Super Contributions (Salary Sacrifice)": {
        taxExcluded: true,
        taxDeductible: false,
      },
      "Super Contributions (SG)": { taxExcluded: true, taxDeductible: false },
      "Super Contributions (Non-concessional)": {
        taxExcluded: true,
        taxDeductible: false,
      },
      "Super Investment Returns": { taxExcluded: true, taxDeductible: false },
    },
  },
  {
    name: "Wages & Salary",
    subcategories: [
      "Bonus",
      "Commission",
      "Employer Matching",
      "Gross Pay",
      "Net Pay",
      "Overtime",
      "Stock Options",
    ],
  },
];

export const DEFAULT_EXPENSE_CATEGORIES: DefaultCategoryDefinition[] = [
  {
    name: "Automobile",
    subcategories: [
      "Accessories",
      "Car Payment",
      "Charging",
      "Cleaning",
      "Fines",
      "Fuel",
      "Insurance",
      "Maintenance",
      "Parking",
      "Parts",
      "Registration",
      "Tolls",
    ],
  },
  {
    name: "Bank Fees",
    subcategories: [
      "Annual Fee",
      "ATM",
      "Foreign Transaction",
      "Other",
      "Overdraft",
      "Service Charge",
    ],
  },
  {
    name: "Bills",
    subcategories: [
      "Electricity",
      "Internet",
      "Mobile Phone",
      "Natural Gas",
      "Rates",
      "Rent",
      "Telephone",
      "Television",
      "Waste Collection",
      "Water & Sewer",
    ],
  },
  {
    name: "Business",
    subcategories: [
      "Airfare",
      "Car Rental",
      "Dining Out",
      "Fuel",
      "Lodging",
      "Mileage",
      "Miscellaneous",
      "Mobile Phone",
      "Office Supplies",
      "Parking",
      "Software",
      "Transit",
    ],
  },
  { name: "Cash Withdrawal", subcategories: [] },
  { name: "Charitable Donations", subcategories: [] },
  {
    name: "Childcare",
    subcategories: [
      "Activities",
      "Allowance",
      "Babysitting",
      "Clothing",
      "Daycare",
      "School Supplies",
      "Sports",
      "Toys & Games",
    ],
  },
  {
    name: "Clothing",
    subcategories: ["Accessories", "Clothes", "Outerwear", "Shoes"],
  },
  {
    name: "Education",
    subcategories: ["Books", "Fees", "Supplies", "Tuition"],
  },
  {
    name: "Food",
    subcategories: [
      "Alcohol",
      "Coffee Shops",
      "Dining Out",
      "Groceries",
      "Takeout",
    ],
  },
  {
    name: "Gifts",
    subcategories: [
      "Anniversary",
      "Birthday",
      "Cards",
      "Flowers",
      "Holiday",
      "Wedding",
    ],
  },
  {
    name: "Government Fees",
    subcategories: ["Licences & Permits", "Passport"],
  },
  {
    name: "Healthcare",
    subcategories: [
      "Counselling",
      "Dental",
      "Disability",
      "Eyecare",
      "Fitness",
      "Hospital",
      "Insurance",
      "Medication",
      "Physician",
      "Physiotherapy",
      "Supplies",
    ],
  },
  {
    name: "Housing",
    subcategories: [
      "Fees",
      "Garden",
      "Home Improvement",
      "Maintenance",
      "Mortgage Interest",
      "Mortgage Principal",
      "Rent",
      "Supplies",
      "Tools",
    ],
  },
  {
    name: "Insurance",
    subcategories: ["Home", "Life", "Renter", "Travel"],
  },
  { name: "Interest Expense", subcategories: [] },
  {
    name: "Investment Property Expenses",
    subcategories: [
      "Council Rates",
      "Depreciation",
      "Insurance",
      "Interest",
      "Land Tax",
      "Leasing Fees",
      "Property Management",
      "Repairs & Maintenance",
      "Strata Fees",
      "Sundry",
      "Water",
    ],
  },
  {
    name: "Leisure",
    subcategories: [
      "Books & Magazines",
      "Camping",
      "Concerts",
      "Cultural Events",
      "Games",
      "Hobbies",
      "Movies",
      "Music",
      "Sporting Events",
      "Sporting Goods",
      "Sports",
      "TV Streaming Service",
    ],
  },
  {
    name: "Loan",
    subcategories: ["Loan Interest", "Loan Principal"],
  },
  {
    name: "Miscellaneous",
    subcategories: [],
  },
  { name: "Other Tax Deductions", subcategories: [] },
  {
    name: "Personal Care",
    subcategories: [
      "Cosmetics",
      "Dry Cleaning",
      "Haircut",
      "Laundry",
      "Spa",
      "Toiletries",
    ],
  },
  {
    name: "Pet Care",
    subcategories: ["Food", "Grooming", "Supplies", "Veterinarian"],
  },
  {
    name: "Professional Services",
    subcategories: ["Accounting", "Financial Advice", "Legal"],
    // Tax excluded is set on the advice and legal subcategories, not the parent:
    // an ancestor's Tax excluded flag drops every row under it from the summary,
    // so Accounting (Tax deductible) can only be counted if the parent is included.
    subFlags: {
      Accounting: { taxExcluded: false, taxDeductible: true },
      "Financial Advice": { taxExcluded: true, taxDeductible: false },
      Legal: { taxExcluded: true, taxDeductible: false },
    },
  },
  {
    name: SUPER_PARENT_NAMES.expense,
    subcategories: ["Contribution Tax", "Super Fees", "Super Insurance"],
    subFlags: {
      "Contribution Tax": { taxExcluded: true, taxDeductible: false },
      "Super Fees": { taxExcluded: true, taxDeductible: false },
      "Super Insurance": { taxExcluded: true, taxDeductible: false },
    },
  },
  {
    name: "Taxes",
    subcategories: ["Income Tax", "Other", "Property Tax", "Sales Tax"],
  },
  {
    name: "Technology",
    subcategories: ["Hardware", "Software", "Subscriptions", "Web Hosting"],
  },
  {
    name: "Transportation",
    subcategories: ["Bicycle", "Public Transit", "Rideshare", "Taxi"],
  },
  {
    name: "Vacation",
    subcategories: [
      "Activities",
      "Airfare",
      "Car Rental",
      "Fuel",
      "Lodging",
      "Miscellaneous",
      "Parking",
    ],
  },
];

/**
 * The short Transfer set a new user starts with: money moved between the
 * person's own accounts, which is neither income nor spending. It sits under one
 * parent so it groups in a picker; nothing requires a Transfer category to have
 * a parent. A Transfer category goes only on a transfer.
 */
export const DEFAULT_TRANSFER_CATEGORIES: DefaultCategoryDefinition[] = [
  {
    name: "Transfers",
    subcategories: [
      "Between Own Accounts",
      "Cash Withdrawals",
      "Credit Card Payments",
      "Investment Contributions",
      "Savings Contributions",
    ],
  },
];

/**
 * The Tax Summary starts from "spending is not tax-relevant" and from "income
 * is taxable". A new user's catalog marks the parents a tax return claims as
 * Tax deductible (`DEFAULT_TAX_DEDUCTIBLE_EXPENSE`), keeps those and Taxes in
 * the summary, and carries the Tax excluded flag on every other expense parent
 * and on the income parents listed in `DEFAULT_TAX_EXCLUDED_INCOME`.
 * Subcategories inherit their parent's flags, so only parents are set. English
 * names, matched before the catalog is localized.
 */
export const DEFAULT_TAX_DEDUCTIBLE_EXPENSE: ReadonlySet<string> = new Set([
  "Business",
  "Charitable Donations",
  "Investment Property Expenses",
  "Other Tax Deductions",
]);

export const DEFAULT_TAX_INCLUDED_EXPENSE: ReadonlySet<string> = new Set([
  ...DEFAULT_TAX_DEDUCTIBLE_EXPENSE,
  SUPER_PARENT_NAMES.expense,
  "Professional Services",
  "Taxes",
]);

export const DEFAULT_TAX_EXCLUDED_INCOME: ReadonlySet<string> = new Set([
  "Property Value Changes",
  "Retirement Income",
]);

/**
 * Defaults that start with Automatic sign off, by `default_key`. A parent's
 * subcategories inherit it, so they are not listed. The migration
 * `20261228030000_default_categories_auto_sign_off.sql` gave existing books the
 * same setting.
 */
export const DEFAULT_AUTO_SIGN_OFF_KEYS: ReadonlySet<string> = new Set([
  "automobile.sub.insurance",
  "automobile.sub.registration",
  "bills.sub.electricity",
  "clothing",
  "food.sub.groceries",
  "healthcare",
  "insurance",
  "investmentPropertyExpenses.sub.insurance",
  "superannuationExpenses.sub.superInsurance",
  "taxes",
]);

/** A default category's own Automatic sign: off, or unset (inherit, else on). */
export function defaultAutoSign(key: string): false | null {
  return DEFAULT_AUTO_SIGN_OFF_KEYS.has(key) ? false : null;
}

/**
 * `default_key`s no catalog creates any more. A category still carrying one is
 * an ordinary category again, so it can be deleted. `frankingCredits`: a
 * franking credit is recorded on the investment tax statement, not as a category.
 * The rest were taken out of the catalog by its owner (2026-12-27).
 */
export const RETIRED_DEFAULT_KEYS: ReadonlySet<string> = new Set([
  "frankingCredits",
  "otherIncome.sub.rentalIncome",
  "wagesSalary.sub.tips",
  "wagesSalary.sub.vacationPay",
  "leisure.sub.electronics",
  "miscellaneous.sub.other",
  "miscellaneous.sub.postage",
  "furnishings",
  "furnishings.sub.accessories",
  "furnishings.sub.appliances",
  "furnishings.sub.bathroom",
  "furnishings.sub.bedroom",
  "furnishings.sub.decor",
  "furnishings.sub.dishes",
  "furnishings.sub.kitchen",
  "furnishings.sub.livingRoom",
  "furnishings.sub.office",
  "furnishings.sub.outdoor",
]);

/** Whether a name is in one of the sets above, ignoring case: an imported file's own spelling. */
function inDefaultSet(set: ReadonlySet<string>, name: string): boolean {
  const wanted = name.trim().toLowerCase();
  return [...set].some((entry) => entry.toLowerCase() === wanted);
}

/** The type of a default subcategory, by its English name; null when it is not a default. */
export function defaultSubType(name: string): "income" | "expense" | null {
  if (DEFAULT_INCOME_CATEGORIES.some((c) => c.subcategories.includes(name)))
    return "income";
  if (DEFAULT_EXPENSE_CATEGORIES.some((c) => c.subcategories.includes(name)))
    return "expense";
  return null;
}

/** The tax flags a default subcategory starts with, by its English name; none when it is not a default. */
export function defaultSubFlags(name: string): {
  taxExcluded: boolean;
  taxDeductible: boolean;
} {
  for (const set of [DEFAULT_INCOME_CATEGORIES, DEFAULT_EXPENSE_CATEGORIES]) {
    for (const cat of set) {
      const flags = cat.subFlags?.[name];
      if (flags) return { ...flags };
    }
  }
  return { taxExcluded: false, taxDeductible: false };
}

/** Whether a default parent category starts with Tax excluded switched on. */
export function defaultTaxExcluded(
  type: "income" | "expense" | "transfer",
  parentName: string,
): boolean {
  if (type === "expense")
    return !inDefaultSet(DEFAULT_TAX_INCLUDED_EXPENSE, parentName);
  if (type === "income")
    return inDefaultSet(DEFAULT_TAX_EXCLUDED_INCOME, parentName);
  return false;
}

/** Whether a default parent category starts with Tax deductible switched on. */
export function defaultTaxDeductible(
  type: "income" | "expense" | "transfer",
  parentName: string,
): boolean {
  return (
    type === "expense" &&
    inDefaultSet(DEFAULT_TAX_DEDUCTIBLE_EXPENSE, parentName)
  );
}

/** The country-neutral catalog, used when no country is selected. */
export const GENERIC_CATEGORY_SET: DefaultCategorySet = {
  income: DEFAULT_INCOME_CATEGORIES,
  expense: DEFAULT_EXPENSE_CATEGORIES,
  transfer: DEFAULT_TRANSFER_CATEGORIES,
};
