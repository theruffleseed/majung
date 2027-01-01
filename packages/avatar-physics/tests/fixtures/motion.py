"""A made-up motion used by the tests: a few sine waves, no captured or third-party data."""
import math

DT = 1 / 120
STEPS = 160


def synthetic(t):
    s = lambda hz, phase=0.0: math.sin(2 * math.pi * hz * t + phase)
    ramp = min(1.0, t / 0.3) ** 2
    drive = [3 * s(1.4), 9 * s(2.8, 0.4), 4 * s(2.8, 1.1), 0.8 * s(2.8), 2.2 * s(1.4, 0.7), 0.7 * s(1.4, 2.0),
             14 * s(2.8, 1.6), 19 * s(1.4, 2.2), 6 * s(1.4, 3.5)]
    drive = [ramp * x for x in drive]
    drive[1] -= 9.80665
    return drive, ramp * 0.9 * s(1.4, 0.2)
