"""Tests for the Python data scripts. Run from this folder:

    python3 -m unittest test_scripts.py
"""

import unittest

from common import figure, number, rebase, squash
from fetch_electricity import average, column, price, utility_id, whole_bill
from fetch_jobs import hosting, per_thousand, place as jobs_place, totals
from fetch_output import place as output_place


class Shared(unittest.TestCase):
    def test_county_names_from_different_agencies_meet(self):
        self.assertEqual(squash('Doña Ana County'), squash('Dona Ana'))
        self.assertEqual(squash('St. Louis County'), squash('Saint Louis'))
        self.assertEqual(squash("Prince George's County"), squash('Prince Georges'))
        self.assertEqual(squash('East Baton Rouge Parish'), squash('East Baton Rouge'))
        self.assertNotEqual(squash('Fairfax County'), squash('Fairfax city'))
        self.assertEqual(squash('Charles City County'), squash('Charles') + 'city')

    def test_cells_that_are_not_numbers(self):
        self.assertEqual([number('.'), number(None), number(''), number('12.5'), number(-3)], [0.0, 0.0, 0.0, 12.5, 0.0])
        self.assertEqual([figure('1,234.5'), figure('(D)'), figure(None), figure(0), figure('-2')], [1234.5, None, None, 0.0, -2.0])

    def test_rebase_starts_every_place_at_100(self):
        self.assertEqual(rebase([50, 75, None, 100], 0), [100.0, 150.0, None, 200.0])
        self.assertEqual(rebase([None, 75], 0), [None, None])
        self.assertEqual(rebase([0, 75], 0), [None, None])


class Electricity(unittest.TestCase):
    def test_price_is_cents_per_kilowatt_hour(self):
        # 1,400 thousand dollars for 10,000 megawatt-hours is 14 cents a kilowatt-hour.
        self.assertEqual(price(1400, 10000), 14.0)

    def test_price_refuses_thin_or_absurd_figures(self):
        self.assertIsNone(price(10, 50))         # too little electricity to mean anything
        self.assertIsNone(price(0, 10000))
        self.assertIsNone(price(100000, 10000))  # ten dollars a kilowatt-hour is a typing error
        self.assertIsNone(price(1, 10000))

    def test_whole_bill_adds_energy_and_delivery_prices(self):
        # Full service: 1,000 for 10,000. Split bills: energy 8 cents plus delivery 6 cents on 5,000 delivered.
        revenue, mwh = whole_bill({'bundled': [1000.0, 10000.0], 'energy': [480.0, 6000.0], 'delivery': [300.0, 5000.0]})
        self.assertAlmostEqual(revenue, 1000 + (0.08 + 0.06) * 5000)
        self.assertEqual(mwh, 15000.0)
        self.assertEqual(whole_bill({'bundled': [1000.0, 10000.0]}), [1000.0, 10000.0])
        self.assertEqual(whole_bill({'bundled': [1000.0, 10000.0], 'energy': [5.0, 0.0]}), [1000.0, 10000.0])

    def test_outage_minutes_are_weighted_by_customers(self):
        # 100 minutes for 1,000 customers and 200 minutes for 3,000 is 175 minutes for the average customer.
        self.assertEqual(average([100 * 1000 + 200 * 3000, 4000]), 175)
        self.assertIsNone(average([0.0, 0.0]))

    def test_sheet_helpers(self):
        self.assertEqual(utility_id(55.0), '55')
        self.assertEqual(column(['Data Year', 'Utility Number', 'SERVICE_TYPE', 'State'], 'Service Type'), 2)
        with self.assertRaises(ValueError):
            column(['a', 'b'], 'State')


class Jobs(unittest.TestCase):
    ROW = {'area_fips': '47037', 'own_code': '0', 'industry_code': '10', 'agglvl_code': '70', 'disclosure_code': '', 'annual_avg_emplvl': '554677', 'annual_avg_wkly_wage': '1658'}

    def test_area_codes(self):
        self.assertEqual([jobs_place('US000'), jobs_place('47000'), jobs_place('47037')], ['US', '47', '47037'])
        self.assertEqual([jobs_place('47999'), jobs_place('72001'), jobs_place('C1234'), jobs_place('USMSA')], [None, None, None, None])

    def test_totals_keep_all_jobs_and_private_jobs_apart(self):
        rows = [self.ROW, {**self.ROW, 'own_code': '5', 'agglvl_code': '71', 'annual_avg_emplvl': '498568'}, {**self.ROW, 'own_code': '1', 'agglvl_code': '71', 'annual_avg_emplvl': '8849'}, {**self.ROW, 'area_fips': '47001', 'disclosure_code': 'N'}]
        self.assertEqual(totals(rows), {'47037': {'jobs': 554677, 'pay': 1658, 'private': 498568}})

    def test_a_withheld_figure_is_unknown_not_zero(self):
        base = {**self.ROW, 'own_code': '5', 'industry_code': '518', 'agglvl_code': '75'}
        rows = [{**base, 'annual_avg_emplvl': '2182'}, {**base, 'area_fips': '41049', 'disclosure_code': 'N', 'annual_avg_emplvl': '0'}, {**base, 'own_code': '3', 'annual_avg_emplvl': '11'}]
        self.assertEqual(hosting(rows), {'47037': 2182, '41049': None})
        self.assertEqual(per_thousand(2182, 498568), 4.4)
        self.assertEqual(per_thousand(0, 5000), 0.0)
        self.assertIsNone(per_thousand(None, 5000))
        self.assertIsNone(per_thousand(10, 0))


class Output(unittest.TestCase):
    def test_area_codes(self):
        self.assertEqual([output_place(' "00000"'), output_place('"47000"'), output_place('47037')], ['US', '47', '47037'])
        # A Virginia city and county published as one figure, a region, and a territory.
        self.assertEqual([output_place('51901'), output_place('91000'), output_place('72001')], [None, None, None])


if __name__ == '__main__':
    unittest.main()
