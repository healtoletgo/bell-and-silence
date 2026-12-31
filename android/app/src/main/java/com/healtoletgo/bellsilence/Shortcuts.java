package com.healtoletgo.bellsilence;

import android.content.Context;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** The icon's long press: up to four practices, latest played first. */
final class Shortcuts {

    private static final int SHOWN = 4;

    private static ShortcutInfoCompat of(Context c, Practices.Practice p, int rank) {
        return new ShortcutInfoCompat.Builder(c, p.id)
            .setShortLabel(p.name)
            .setRank(rank)
            .setIcon(IconCompat.createWithResource(c, R.drawable.shortcut_play))
            .setIntent(Practices.play(c, p.id))
            // voice: "open ‹name›" (res/xml/shortcuts.xml)
            .addCapabilityBinding("actions.intent.OPEN_APP_FEATURE", "feature", Collections.singletonList(p.name))
            .build();
    }

    /** Throws when Android refuses. */
    static void update(Context c, List<Practices.Practice> list) {
        List<ShortcutInfoCompat> shown = new ArrayList<>();
        for (int i = 0; i < Math.min(SHOWN, list.size()); i++) shown.add(of(c, list.get(i), i));
        if (!ShortcutManagerCompat.setDynamicShortcuts(c, shown)) throw new IllegalStateException(
            "Android refused the shortcuts for now"
        );
        // one pinned to the home screen follows its practice's name, or says it is gone
        List<ShortcutInfoCompat> kept = new ArrayList<>();
        List<String> gone = new ArrayList<>();
        for (ShortcutInfoCompat s : ShortcutManagerCompat.getShortcuts(c, ShortcutManagerCompat.FLAG_MATCH_PINNED)) {
            Practices.Practice p = Practices.find(list, s.getId());
            if (p == null) gone.add(s.getId());
            else kept.add(of(c, p, list.indexOf(p)));
        }
        if (!kept.isEmpty()) {
            ShortcutManagerCompat.enableShortcuts(c, kept);
            if (!ShortcutManagerCompat.updateShortcuts(c, kept)) throw new IllegalStateException(
                "Android refused the pinned shortcuts for now"
            );
        }
        if (!gone.isEmpty()) ShortcutManagerCompat.disableShortcuts(c, gone, "This practice is no longer in Bell & Silence.");
    }
}
