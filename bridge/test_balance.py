import unittest
from balance import balance_sample


class BalanceTest(unittest.TestCase):
    def test_equal_load_is_centered(self):
        s = balance_sample([2000] * 4)
        self.assertEqual((s['x'], s['y'], s['weight']), (0, 0, 80))

    def test_front_right_is_positive_x_negative_y(self):
        s = balance_sample([4000, 0, 0, 0])
        self.assertEqual((s['x'], s['y']), (1, -1))

    def test_back_left_is_negative_x_positive_y(self):
        s = balance_sample([0, 0, 0, 4000])
        self.assertEqual((s['x'], s['y']), (-1, 1))

    def test_empty_and_negative_readings(self):
        for values in ([0]*4, [-20]*4, [100]*4):
            s = balance_sample(values)
            self.assertEqual((s['x'], s['y']), (0, 0))


if __name__ == '__main__':
    unittest.main()
