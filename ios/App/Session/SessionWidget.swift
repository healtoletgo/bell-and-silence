// The Live Activity: the practice playing, on the Lock Screen and in the Dynamic Island. Its time
// counts down by itself (no updates while it plays); the picture is the app's sky made simple: the
// sun on its arc over a hill, where the practice is. Its icons are the app's own (Assets.xcassets,
// from src/icons.ts and the mark by npm run icons), never the system's.
import ActivityKit
import SwiftUI
import WidgetKit

@main
struct SessionWidgets: WidgetBundle {
    var body: some Widget {
        SessionActivity()
        if #available(iOS 17.0, *) { PracticeWidget() }
        if #available(iOS 18.0, *) { PlayControl() }
    }
}


struct SessionActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: SessionAttributes.self) { ctx in
            HStack(spacing: 14) {
                Arc(progress: ctx.state.progress).frame(width: 64, height: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(ctx.attributes.name).font(.system(.headline, design: .serif)).foregroundStyle(Brand.ink)
                    Left(state: ctx.state).font(.subheadline).foregroundStyle(.secondary)
                }
                Spacer()
                PressButton(state: ctx.state.state)
            }
            .padding()
            .activityBackgroundTint(Brand.ground)
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { ctx in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Arc(progress: ctx.state.progress).frame(width: 56, height: 34) }
                DynamicIslandExpandedRegion(.center) { Text(ctx.attributes.name).font(.headline).lineLimit(1) }
                DynamicIslandExpandedRegion(.trailing) { Left(state: ctx.state).font(.headline).monospacedDigit() }
                DynamicIslandExpandedRegion(.bottom) { PressButton(state: ctx.state.state) }
            } compactLeading: {
                Image("mark")
            } compactTrailing: {
                Left(state: ctx.state).monospacedDigit().frame(maxWidth: 52)
            } minimal: {
                Image("mark")
            }
        }
    }
}

/** The player's own button: Pause while playing, Resume while paused; none when complete (Again is in the app). */
struct PressButton: View {
    let state: SessionState
    var body: some View {
        if #available(iOS 17.0, *), state != .complete {
            let playing = state == .playing
            Button(intent: Press(to: (playing ? SessionState.paused : .playing).rawValue)) {
                Image(playing ? "pause" : "play")
                    .foregroundStyle(Brand.buttonInk)
            }
            .buttonStyle(.borderedProminent)
            .tint(Brand.button)
            .accessibilityLabel(playing ? "Pause" : "Resume")
        }
    }
}

/**
 * The time left: counting down while it plays, held while paused, "complete" at the end. With no
 * end, the time it has run, counting up.
 */
struct Left: View {
    let state: SessionAttributes.ContentState
    var body: some View {
        switch state.state {
        case .playing:
            if let end = state.endsAt {
                Text(timerInterval: Date()...max(Date(), end), countsDown: true)
            } else {
                Text(state.startedAt, style: .timer)
            }
        case .paused:
            Text("\(clock(state.length.map { $0 - state.at } ?? state.at)) · paused")
        case .complete:
            Text("complete")
        }
    }
}

/** The sky made simple: a hill, the sun's arc dotted, the sun where the practice is. */
struct Arc: View {
    let progress: Double
    var body: some View {
        Canvas { g, size in
            let w = size.width, h = size.height
            let r = min(w / 2, h) * 0.9
            let c = CGPoint(x: w / 2, y: h * 0.95)
            var dots = Path()
            for i in 0...12 {
                let a = Double.pi * (1 - Double(i) / 12)
                dots.addEllipse(in: CGRect(x: c.x + r * cos(a) - 0.8, y: c.y - r * sin(a) - 0.8, width: 1.6, height: 1.6))
            }
            g.fill(dots, with: .color(.white.opacity(0.4)))
            var hill = Path()
            hill.move(to: CGPoint(x: 0, y: h))
            hill.addQuadCurve(to: CGPoint(x: w, y: h * 0.8), control: CGPoint(x: w * 0.4, y: h * 0.55))
            hill.addLine(to: CGPoint(x: w, y: h))
            hill.closeSubpath()
            g.fill(hill, with: .color(Brand.hill))
            let a = Double.pi * (1 - progress)
            let s = CGPoint(x: c.x + r * cos(a), y: c.y - r * sin(a))
            g.fill(Path(ellipseIn: CGRect(x: s.x - 5, y: s.y - 5, width: 10, height: 10)), with: .color(Brand.sun))
        }
    }
}
