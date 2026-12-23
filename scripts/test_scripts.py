"""Tests for the Python data scripts. Run from this folder:

    python3 -m unittest test_scripts.py
"""

import json
import os
import tempfile
import unittest

from common import figure, number, rebase, squash
from fetch_electricity import average, column, price, utility_id, whole_bill
from fetch_jobs import hosting, per_thousand, place as jobs_place, totals
from fetch_output import place as output_place
from fetch_permits import emissions, is_data_center, is_rough, located, permit_holders, same_records, size_class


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


class Permits(unittest.TestCase):
    def test_a_data_center_is_known_by_its_code_or_its_name(self):
        self.assertTrue(is_data_center('VANTAGE VA2', '518210'))
        self.assertTrue(is_data_center('ACME', '541511 518210'))
        self.assertTrue(is_data_center('Mesa Data Center', '551114'))
        self.assertTrue(is_data_center('QTS DATACENTERS', ''))
        self.assertFalse(is_data_center('Data Centered Dry Cleaning', '812320'))
        self.assertFalse(is_data_center('Quarry', '5182101'))

    def test_size_classes(self):
        self.assertEqual(size_class('Major Emissions'), 'major')
        self.assertEqual(size_class('Synthetic Minor Emissions'), 'synthetic minor')
        self.assertEqual(size_class('Minor Emissions'), 'minor')
        self.assertIsNone(size_class('Unknown'))

    @staticmethod
    def permit(**over):
        return {'REGISTRY_ID': '1', 'FACILITY_NAME': 'A Data Center', 'NAICS_CODES': '518210', 'AIR_OPERATING_STATUS_CODE': 'OPR', 'AIR_POLLUTANT_CLASS_DESC': 'Minor Emissions', **over}

    def test_several_permits_at_one_site_become_one_record(self):
        found = permit_holders([self.permit(AIR_OPERATING_STATUS_CODE='CNS'), self.permit(AIR_POLLUTANT_CLASS_DESC='Synthetic Minor Emissions')])
        self.assertEqual(found, {'1': {'name': 'A Data Center', 'class': 'synthetic minor', 'status': 'running', 'permits': 2}})

    def test_closed_sites_and_other_businesses_are_left_out(self):
        self.assertEqual(permit_holders([self.permit(AIR_OPERATING_STATUS_CODE='CLS'), self.permit(FACILITY_NAME='Quarry', NAICS_CODES='212312'), self.permit(REGISTRY_ID='')]), {})

    def test_position_and_record_are_added_and_a_site_with_no_position_is_dropped(self):
        found = permit_holders([self.permit(), self.permit(REGISTRY_ID='2')])
        row = {'REGISTRY_ID': '1', 'FAC_LAT': '39.04', 'FAC_LONG': '-77.48', 'FAC_CITY': 'ASHBURN', 'FAC_STATE': 'VA', 'FAC_COLLECTION_METHOD': 'ADDRESS MATCHING-HOUSE NUMBER', 'FAC_ACCURACY_METERS': '30', 'CAA_QTRS_WITH_NC': '3', 'CAA_PENALTIES': '12500'}
        out = located(found, [row, {**row, 'REGISTRY_ID': '2', 'FAC_LAT': ''}, {**row, 'REGISTRY_ID': '3'}])
        self.assertEqual(list(out), ['1'])
        self.assertEqual((out['1']['violationQuarters'], out['1']['penalties'], out['1']['city']), (3, 12500, 'Ashburn'))
        blank = located(found, [{**row, 'CAA_QTRS_WITH_NC': '', 'CAA_PENALTIES': ''}])
        self.assertEqual((blank['1']['violationQuarters'], blank['1']['penalties']), (0, 0))

    def test_a_position_that_is_only_a_town_or_zip_code_is_marked_rough(self):
        self.assertTrue(is_rough('ZIP CODE-CENTROID', ''))
        self.assertTrue(is_rough('', '11000'))
        self.assertFalse(is_rough('ADDRESS MATCHING-HOUSE NUMBER', '30'))
        self.assertFalse(is_rough('', ''))
        found = permit_holders([self.permit(REGISTRY_ID=str(i)) for i in range(4)])
        rows = [{'REGISTRY_ID': str(i), 'FAC_LAT': '39' if i < 3 else '40', 'FAC_LONG': '-77', 'FAC_CITY': '', 'FAC_STATE': 'VA', 'CAA_QTRS_WITH_NC': '', 'CAA_PENALTIES': '', 'FAC_COLLECTION_METHOD': '', 'FAC_ACCURACY_METERS': ''} for i in range(4)]
        self.assertEqual([k for k, s in located(found, rows).items() if s.get('rough')], ['0', '1', '2'])

    def test_a_new_fetch_time_alone_does_not_count_as_a_change(self):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, 'permits.json')
            self.assertFalse(same_records(path, []))
            with open(path, 'w', encoding='utf8') as f:
                json.dump({'fetchedAt': 'then', 'facilities': [{'id': '1'}]}, f)
            self.assertTrue(same_records(path, [{'id': '1'}]))
            self.assertFalse(same_records(path, [{'id': '1'}, {'id': '2'}]))

    def test_emissions_use_the_newest_year_in_tons(self):
        row = {'REGISTRY_ID': '1', 'PGM_SYS_ACRNM': 'EIS', 'POLLUTANT_NAME': 'Nitrogen oxides', 'ANNUAL_EMISSION': '4000', 'REPORTING_YEAR': '2020', 'UNIT_OF_MEASURE': 'Pounds'}
        rows = [{**row, 'REPORTING_YEAR': '2017', 'ANNUAL_EMISSION': '90000'}, row, {**row, 'ANNUAL_EMISSION': '1000'}, {**row, 'REGISTRY_ID': '9'}, {**row, 'PGM_SYS_ACRNM': 'E-GGRT'}, {**row, 'POLLUTANT_NAME': 'Lead'}]
        self.assertEqual(emissions(rows, {'1'}), {'1': {'year': 2020, 'nox': 2.5}})


if __name__ == '__main__':
    unittest.main()
