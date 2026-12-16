"""Small checks for the analysis. Run with: python -m unittest"""

import io
import unittest
from pathlib import Path

from analysis import analyze

SAMPLE = Path(__file__).parent / "data" / "sample_transactions.csv"


def analyze_rows(*rows):
    """Build a tiny CSV in memory and analyze it."""
    text = "date,description,category,amount\n" + "\n".join(rows)
    return analyze(io.BytesIO(text.encode("utf-8")))


class AnalysisTests(unittest.TestCase):
    def test_sample_file(self):
        result = analyze(SAMPLE)
        self.assertEqual(result["count"], 35)
        self.assertEqual(result["total"], 20347)
        self.assertEqual(len(result["flagged"]), 6)

    def test_summaries_add_up_to_total(self):
        result = analyze(SAMPLE)
        for group in ("by_category", "by_month"):
            self.assertEqual(sum(x["total"] for x in result[group]), result["total"])

    def test_same_purchase_on_another_day_is_not_repeated(self):
        result = analyze_rows("2026-01-01,Bus,Transport,40", "2026-01-02,Bus,Transport,40")
        self.assertEqual(result["flagged"], [])

    def test_exactly_three_times_median_is_not_large(self):
        rows = [f"2026-01-0{day},Shop,Food,100" for day in range(1, 5)]
        self.assertEqual(analyze_rows(*rows, "2026-01-05,Shop,Food,300")["flagged"], [])
        self.assertEqual(len(analyze_rows(*rows, "2026-01-05,Shop,Food,301")["flagged"]), 1)

    def test_small_category_is_not_checked_for_large_amounts(self):
        rows = [f"2026-01-0{day},Shop,Food,100" for day in range(1, 4)]
        self.assertEqual(analyze_rows(*rows, "2026-01-05,Shop,Food,9000")["flagged"], [])

    def test_bad_values_give_a_clear_error(self):
        for row in ("31/01/2026,Bus,Transport,40", "2026-01-01,Bus,Transport,abc",
                    "2026-01-01,Bus,Transport,-5", "2026-01-01,Bus,Transport,inf"):
            with self.subTest(row=row), self.assertRaisesRegex(ValueError, "Transaction 1"):
                analyze_rows(row)

    def test_month_filter(self):
        everything = analyze(SAMPLE)
        february = analyze(SAMPLE, "2026-02")
        self.assertEqual(february["count"], 12)
        self.assertEqual(february["total"], 5929)
        # Filtering must not change which February transactions are flagged.
        expected = [x for x in everything["flagged"] if x["date"].startswith("2026-02")]
        self.assertEqual(february["flagged"], expected)
        # The month chart still shows every month.
        self.assertEqual(february["by_month"], everything["by_month"])

    def test_month_without_transactions(self):
        with self.assertRaisesRegex(ValueError, "no transactions for that month"):
            analyze(SAMPLE, "2030-01")

    def test_missing_column(self):
        with self.assertRaisesRegex(ValueError, "Missing required columns: Category"):
            analyze(io.BytesIO(b"date,description,amount\n2026-01-01,Bus,40"))


if __name__ == "__main__":
    unittest.main()
