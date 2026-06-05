import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

if (!process.env.GEMINI_API_KEY) {
    console.error('WARNING: GEMINI_API_KEY is not set, AI features will not work.');
}

const stripMarkdown = (text) => {
    let cleaned = text.trim();

    if (cleaned.startsWith('```json')) {
        cleaned = cleaned.replace(/```json\n?/g, '').replace(/```\n?$/g, '');
    } else if (cleaned.startsWith('```')) {
        cleaned = cleaned.replace(/```\n?/g, '');
    }

    return cleaned.trim();
};

export const generateMonthlyInsight = async ({
    totalIncome,
    totalExpense,
    savingsRate,
    expenseBreakdown,
    previousMonths,
    currency = 'USD',
}) => {
    const breakdownText = expenseBreakdown.length > 0
        ? expenseBreakdown.map((c) => `- ${c.category}: ${currency} ${c.amount.toFixed(2)}`).join('\n')
        : '- No expenses recorded yet';

    const trendText = previousMonths.length > 0
        ? previousMonths
            .map(
                (m) =>
                    `- ${m.month}: Income ${currency} ${m.income.toFixed(2)}, Expenses ${currency} ${m.expense.toFixed(2)}`,
            )
            .join('\n')
        : '- No previous month data available';

    const prompt = `Analyze this user's monthly financial data and generate actionable insights.
Currency: ${currency}
Total Income (this month): ${currency} ${totalIncome.toFixed(2)}
Total Expenses (this month): ${currency} ${totalExpense.toFixed(2)}
Savings Rate: ${savingsRate.toFixed(1)}%

Expense breakdown by category (this month):
${breakdownText}

Previous months trend:
${trendText}

Return ONLY valid JSON (no markdown, no commentary) in this exact structure:
{
  "summary": "2-3 sentence summary of the user's financial health this month",
  "highlights": ["Positive observation 1", "Positive observation 2"],
  "concerns": ["Concern 1", "Concern 2"],
  "recommendations": [
    {"title": "Short title", "detail": "Actionable suggestion (1-2 sentences)"}
  ],
  "topSpendingCategory": "Category name or NULL",
  "estimatedMonthlySavings": number,
  "healthScore": number
}

Constraints:
- "healthScore" must be an integer between 0 and 100.
- Provide 3 recommendations.
- Reference actual numbers from the data. Tone: friendly but honest.`;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
        });

        const cleaned = stripMarkdown(response.text);
        return JSON.parse(cleaned);
    } catch (error) {
        console.error('Gemini API error (monthly insight): ', error);
        throw new Error('Failed to generate monthly insights.');
    }
};

export const generateBudgetAlert = async ({
    categoryName,
    budgetAmount,
    spentAmount,
    daysIntoPeriod,
    totalPeriodDays,
    currency = 'USD',
}) => {
    const percentUsed = ((spentAmount /  budgetAmount) * 100).toFixed(1);
    const remainingDays = Math.max(totalPeriodDays - daysIntoPeriod, 0);
    const dailySpend = daysIntoPeriod > 0 ? spentAmount / daysIntoPeriod : 0;
    const projectedSpend = dailySpend * totalPeriodDays;
    const spendRatio = budgetAmount > 0 ? (spentAmount / budgetAmount) * 100 : 0;

    const prompt = `Generate a budget alert for the category ${categoryName}.
Currency: ${currency}
Budget: ${currency} ${budgetAmount.toFixed(2)}
Spent: ${currency} ${spentAmount.toFixed(2)}
Days into period: ${daysIntoPeriod}
Total period days: ${totalPeriodDays}
Remaining days: ${remainingDays}
Daily average spend so far: ${currency} ${dailySpend.toFixed(2)}
Projected spend for the full period: ${currency} ${projectedSpend.toFixed(2)}
Percent of budget used: ${spendRatio.toFixed(1)}%

Return ONLY valid JSON (no markdown, no commentary) in this exact structure:
{
  "title": "Short alert title",
  "severity": "info|warning|critical",
  "message": "One clear summary sentence about the budget status.",
  "suggestions": [
    "Actionable suggestion 1",
    "Actionable suggestion 2",
    "Actionable suggestion 3"
  ]
}

Constraints:
- Use actual numbers from the provided budget values.
- If the projected spend exceeds the budget by more than 10%, use severity "critical".
- If the budget is on track but above 70%, use severity "warning".
- If the category is under control, use severity "info".
- Keep the tone friendly, concise, and focused on the user's spending behavior.`;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
        });

        const cleaned = stripMarkdown(response.text);
        return JSON.parse(cleaned);
    } catch (error) {
        console.error('Gemini API error (budget alert): ', error);
        throw new Error('Failed to generate budget alert.');
    }
};

export const generateSavingsTips = async ({ topCategories, monthlyIncome, currency = 'USD' }) => {
    const categoryText = topCategories?.length > 0
        ? topCategories.map((c) => `- ${c.category}: ${currency} ${c.amount.toFixed(2)} across ${c.transactionCount}`).join('\n')
        : '- No spending data available';

    const prompt = `Generate personalized savings tips for a user.

Monthly Income (last 30 days): ${currency} ${monthlyIncome.toFixed(2)}
Top spending categories (last 30 days):
${categoryText}

Return ONLY valid JSON (no markdown):
{
  "overallTip": "Top-level 1-sentence advice",
  "tips": [
    {
      "category": "Category this targets",
      "title": "Short tip title",
      "detail": "2-3 sentence actionable suggestion",
      "estimatedSavings": number
    }
  ]
}

Provide exactly 4 tips. Each tip should reference an actual category from the data and include an estimated monthly savings amount. Use a friendly, supportive tone and reference the provided spend amounts where appropriate.`;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
        });

        const cleaned = stripMarkdown(response.text);
        return JSON.parse(cleaned);
    } catch (error) {
        console.error('Gemini API error (savings tips): ', error);
        throw new Error('Failed to generate savings tips.');
    }
};

export const analyzeTransactionList = async ({ transactions, currency = 'USD' }) => {
    const formatDate = (d) => {
        if (!d) return '';
        if (d instanceof Date) {
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${y}-${m}-${day}`;
        }
        return String(d).split('T')[0];
    };

    const lines = transactions
        .slice(0, 50)
        .map((t) => {
            const date = formatDate(t.transaction_date);
            const amt = parseFloat(t.amount).toFixed(2);
            const cat = t.category_name || 'uncategorized';
            const desc = t.description ? ` | ${t.description}` : '';
            return `- ${date}: ${t.type} ${currency} ${amt} | ${cat}${desc}`;
        })
        .join('\n');

    const prompt = `Analyze these ${transactions.length} transactions and provide a concise, helpful spending insight.
Transactions:
${lines}

Return ONLY valid JSON (no markdown):
{
  "insight": "2-4 sentence analysis with specific numbers from the data. Tone: friendly, helpful.",
  "highlight": "Single short phrase capturing the key takeaway (e.g., 'Heavy on dining', 'Stable income', 'Dining down')"
}`;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
        });

        const cleaned = stripMarkdown(response.text);
        return JSON.parse(cleaned);
    } catch (error) {
        console.error('Gemini API error (analyze transactions):', error);
        throw new Error('Failed to analyze transactions.');
    }
};

export const analyzeBudgetList = async ({ budgets, currency = 'USD' }) => {
    const lines = budgets
        .map((b) => {
            const spent = parseFloat(b.spent || 0);
            const total = parseFloat(b.amount || 0);
            const pct = total > 0 ? ((spent / total) * 100).toFixed(1) : '0';
            return `Budget ID ${b.id} | Category: ${b.category_name || 'Unknown'} | Limit: ${currency} ${total.toFixed(2)} | Spent: ${currency} ${spent.toFixed(2)} | Used: ${pct}%`;
        })
        .join('\n');

    const prompt = `You're a personal finance assistant. Analyze each budget below and provide a one-sentence assessment for each.

Today: ${new Date().toISOString().split('T')[0]}

Budgets:
${lines}

For each budget, return:
- status: 'good' (well-paced, under target), 'caution' (approaching limit or above 70%), or 'concerning' (over 100%)
- message: A specific, friendly 1-sentence assessment with actionable feedback or encouragement

Return ONLY valid JSON (no markdown):
{
  "analyses": [
    { "budgetId": number, "status": "good"|"caution"|"concerning", "message": "string" }
  ]
}`;

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
        });

        const cleaned = stripMarkdown(response.text);
        return JSON.parse(cleaned);
    } catch (error) {
        console.error('Gemini API error (analyze budgets):', error);
        throw new Error('Failed to analyze budgets.');
    }
};

export default {
    generateMonthlyInsight,
    generateBudgetAlert,
    generateSavingsTips,
    analyzeBudgetList,
    analyzeTransactionList,
};