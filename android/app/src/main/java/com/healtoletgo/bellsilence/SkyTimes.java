package com.healtoletgo.bellsilence;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.TimeZone;

/** Which moments the wallpaper's stills are drawn for, and which still a moment shows. No Android in it. */
final class SkyTimes {

    static final long MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
    /** Steps between stills: fine where the sky changes (sunrise, sunset), coarse where only the sun or moon moves. */
    private static final long FINE = 5 * MIN, COARSE = 15 * MIN;
    /** How long each side of 06:00 and 18:00 the sky is taken to be changing. */
    private static final long TURNING = 45 * MIN;
    /** A still this old or younger is this hour's: the coarse step and a little. */
    static final long FRESH = 20 * MIN;

    static long timeOfDay(long t, TimeZone zone) {
        return Math.floorMod(t + zone.getOffset(t), DAY);
    }

    /** The moments of the day that begins now, earliest first. */
    static List<Long> plan(long now, TimeZone zone) {
        List<Long> all = new ArrayList<>();
        for (long t = now - Math.floorMod(now, FINE); t <= now + DAY; t += FINE) {
            long of = timeOfDay(t, zone);
            boolean turning = Math.abs(of - 6 * HOUR) <= TURNING || Math.abs(of - 18 * HOUR) <= TURNING;
            if (all.isEmpty() || turning || of % COARSE == 0) all.add(t);
        }
        return all;
    }

    /**
     * The still to show at `now`: this hour's, the latest not after it; with none, the one nearest the
     * same time of day, the latest of equals (the sun's path hardly moves in a day). -1 when there are none.
     */
    static long pick(Collection<Long> stills, long now, TimeZone zone) {
        long fresh = -1;
        for (long t : stills) if (t <= now && now - t <= FRESH && t > fresh) fresh = t;
        if (fresh >= 0) return fresh;
        long best = -1, off = Long.MAX_VALUE, of = timeOfDay(now, zone);
        for (long t : stills) {
            long apart = Math.abs(timeOfDay(t, zone) - of);
            apart = Math.min(apart, DAY - apart);
            if (apart < off || (apart == off && t > best)) {
                best = t;
                off = apart;
            }
        }
        return best;
    }
}
