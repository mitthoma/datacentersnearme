"""python3 -m unittest scripts/test_fetch_electricity.py"""

import unittest

from fetch_electricity import column, number, price, squash, utility_id, whole_bill


class Electricity(unittest.TestCase):
    def test_price_is_cents_per_kilowatt_hour(self):
        # 1,400 thousand dollars for 10,000 megawatt-hours is 14 cents a kilowatt-hour.
        self.assertEqual(price(1400, 10000), 14.0)

    def test_price_refuses_thin_or_absurd_figures(self):
        self.assertIsNone(price(10, 50))        # too little electricity to mean anything
        self.assertIsNone(price(0, 10000))
        self.assertIsNone(price(100000, 10000)) # ten dollars a kilowatt-hour is a typing error
        self.assertIsNone(price(1, 10000))

    def test_whole_bill_adds_energy_and_delivery_prices(self):
        # Full service: 1,000 for 10,000. Split bills: energy 8 cents plus delivery 6 cents on 5,000 delivered.
        revenue, mwh = whole_bill({'bundled': [1000.0, 10000.0], 'energy': [480.0, 6000.0], 'delivery': [300.0, 5000.0]})
        self.assertAlmostEqual(revenue, 1000 + (0.08 + 0.06) * 5000)
        self.assertEqual(mwh, 15000.0)
        self.assertEqual(whole_bill({'bundled': [1000.0, 10000.0]}), [1000.0, 10000.0])
        self.assertEqual(whole_bill({'bundled': [1000.0, 10000.0], 'energy': [5.0, 0.0]}), [1000.0, 10000.0])

    def test_county_names_from_two_agencies_meet(self):
        self.assertEqual(squash('Doña Ana County'), squash('Dona Ana'))
        self.assertEqual(squash('St. Louis County'), squash('Saint Louis'))
        self.assertEqual(squash("Prince George's County"), squash('Prince Georges'))
        self.assertEqual(squash('East Baton Rouge Parish'), squash('East Baton Rouge'))
        self.assertNotEqual(squash('Fairfax County'), squash('Fairfax city'))

    def test_cells_that_are_not_numbers_count_as_nothing(self):
        self.assertEqual([number('.'), number(None), number(''), number('12.5'), number(-3)], [0.0, 0.0, 0.0, 12.5, 0.0])
        self.assertEqual(utility_id(55.0), '55')
        self.assertEqual(column(['Data Year', 'Utility Number', 'SERVICE_TYPE', 'State'], 'Service Type'), 2)
        with self.assertRaises(ValueError):
            column(['a', 'b'], 'State')


if __name__ == '__main__':
    unittest.main()
