package com.healtoletgo.bellsilence;

import static com.healtoletgo.bellsilence.SkyTimes.DAY;
import static com.healtoletgo.bellsilence.SkyTimes.HOUR;
import static com.healtoletgo.bellsilence.SkyTimes.MIN;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.List;
import java.util.TimeZone;
import org.junit.Test;

/** `./gradlew testDebugUnitTest`: which still for which moment. */
public class SkyTimesTest {

    private static final TimeZone UTC = TimeZone.getTimeZone("UTC");
    private static final long MIDNIGHT = 20_000 * DAY;

    private static long at(long hours, long minutes) {
        return MIDNIGHT + hours * HOUR + minutes * MIN;
    }

    @Test
    public void everyFiveMinutesAtSunriseAndSunsetOnly() {
        List<Long> plan = SkyTimes.plan(at(12, 2), UTC);
        assertEquals(at(12, 0), (long) plan.get(0));
        assertTrue(plan.contains(at(18, 5)) && plan.contains(at(29, 25)));
        assertTrue(plan.contains(at(13, 15)) && !plan.contains(at(13, 5)));
        for (int i = 1; i < plan.size(); i++) assertTrue(plan.get(i) - plan.get(i - 1) <= 15 * MIN);
        assertTrue(plan.get(plan.size() - 1) > at(35, 45));
        assertEquals(121, plan.size());
    }

    @Test
    public void theHoursOwnStill() {
        List<Long> plan = SkyTimes.plan(at(12, 0), UTC);
        assertEquals(at(13, 15), SkyTimes.pick(plan, at(13, 29), UTC));
        assertEquals(at(18, 5), SkyTimes.pick(plan, at(18, 9), UTC));
    }

    @Test
    public void afterADayUntouchedTheSameTimeOfDay() {
        List<Long> plan = SkyTimes.plan(at(12, 0), UTC);
        assertEquals(at(18, 5), SkyTimes.pick(plan, at(18, 5) + 3 * DAY, UTC));
        // across midnight, the nearer side
        assertEquals(at(24, 0), SkyTimes.pick(plan, at(23, 58) + 2 * DAY, UTC));
    }

    @Test
    public void theLatestOfEquals() {
        assertEquals(at(37, 0), SkyTimes.pick(List.of(at(13, 0), at(37, 0)), at(85, 0), UTC));
    }

    @Test
    public void noneWhenThereAreNone() {
        assertEquals(-1, SkyTimes.pick(List.of(), at(1, 0), UTC));
    }

    @Test
    public void byTheClockOfTheZone() {
        TimeZone east = TimeZone.getTimeZone("GMT+05:30");
        assertEquals(17 * HOUR + 30 * MIN, SkyTimes.timeOfDay(at(12, 0), east));
    }
}
