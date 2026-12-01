// Home (Practices and Bells, as in the app), a practice, and the player.
import SwiftUI

private let gilded = Color(red: 0.84, green: 0.65, blue: 0.29)

struct HomeView: View {
    @EnvironmentObject var library: Library
    var body: some View {
        NavigationStack {
            List {
                if let problem = library.problem { Text(problem).font(.footnote).foregroundStyle(.red) }
                if let c = library.catalog {
                    Section("Practices") {
                        ForEach(c.practices) { p in
                            NavigationLink(value: p) {
                                VStack(alignment: .leading) {
                                    Text(p.name)
                                    Text(clock(p.length)).font(.footnote).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                    Section("Bells") {
                        ForEach(c.bells) { b in
                            Button {
                                Sound.shared.play(b.bell, from: library)
                            } label: {
                                Label(b.name, systemImage: "play.fill")
                            }
                            .accessibilityLabel("Play \(b.name)")
                        }
                    }
                } else {
                    // nothing yet: the phone sends them when the app is opened there
                    Text("Open Bell & Silence on your iPhone.").foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Bell & Silence")
            .navigationDestination(for: Practice.self) { p in PracticeView(practice: p) }
        }
    }
}

struct PracticeView: View {
    @EnvironmentObject var library: Library
    let practice: Practice
    @State private var playing = false
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                Text(practice.name).font(.headline)
                Text(clock(practice.length)).foregroundStyle(.secondary)
                if !practice.notes.isEmpty { Text(practice.notes).font(.footnote) }
                Button {
                    playing = true
                } label: {
                    Label("Play", systemImage: "play.fill").frame(maxWidth: .infinity)
                }
                .tint(Color(red: 0.25, green: 0.33, blue: 0.23))
            }
        }
        .fullScreenCover(isPresented: $playing) {
            PlayerView(player: Player(practice, library: library), stars: library.catalog?.stars ?? [])
        }
    }
}

struct PlayerView: View {
    @StateObject var player: Player
    let stars: [Star]
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1.0 / 20)) { _ in
            ZStack(alignment: .bottom) {
                SkyView(scene: player.scene, progress: player.practice.length > 0 ? player.at / player.practice.length : 0, breath: player.breath, stars: stars)
                    .ignoresSafeArea()
                VStack(spacing: 4) {
                    Button {
                        player.togglePause()
                    } label: {
                        Image(systemName: player.state == .playing ? "pause.fill" : "play.fill")
                    }
                    .accessibilityLabel(player.state == .playing ? "Pause" : "Resume")
                    .disabled(player.state == .complete)
                    .buttonStyle(.bordered)
                    .frame(width: 56)
                    Text(said).font(.footnote).monospacedDigit().foregroundStyle(.white.opacity(0.85))
                }
            }
        }
        .onAppear { player.start() }
        .onDisappear { player.stop() }
    }
    private var said: String {
        switch player.state {
        case .complete: return "complete"
        case .paused: return "\(clock(player.practice.length - player.at)) · paused"
        case .playing: return clock(player.practice.length - player.at)
        }
    }
}

/** The app's scenes made simple: the sky, the ground, the body crossing; the breath as a circle. */
struct SkyView: View {
    let scene: String
    let progress: Double
    let breath: Double?
    let stars: [Star]
    var body: some View {
        Canvas { g, size in
            let w = size.width, h = size.height
            let space = scene == "space" || scene == "earth"
            let p = min(1, max(0, progress))
            // the sky: day to dusk over the practice; in space, the dark
            let top = space ? Color(red: 0.02, green: 0.03, blue: 0.07) : Color(red: 0.16 + 0.1 * p, green: 0.2, blue: 0.36 - 0.12 * p)
            let low = space ? Color(red: 0.06, green: 0.07, blue: 0.15) : Color(red: 0.55 + 0.25 * p, green: 0.5 - 0.1 * p, blue: 0.45 - 0.15 * p)
            g.fill(Path(CGRect(origin: .zero, size: size)), with: .linearGradient(Gradient(colors: [top, low]), startPoint: .zero, endPoint: CGPoint(x: 0, y: h)))
            let horizon = h * 0.72
            // the real stars, as the app draws them: over the whole sky in space, above the horizon (faint) under a sky
            let skyH = space ? h : horizon
            let half = max(w, skyH) / 2
            for st in stars {
                let x: CGFloat = w / 2 + CGFloat(st.x) * half
                let y: CGFloat = skyH / 2 - CGFloat(st.y) * half
                guard x >= 0, x <= w, y >= 0, y <= skyH else { continue }
                let r = CGFloat(max(0.6, st.r * 0.6))
                g.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)),
                       with: .color(colour(st.fill).opacity(st.a * (space ? 1 : 0.45 * (1 - 0.6 * Double(y / skyH))))))
            }
            // the body on its arc
            let a = Double.pi * (1 - p)
            let r = min(w, h) * 0.42
            let body = CGPoint(x: w / 2 + r * cos(a), y: horizon - r * sin(a) * 0.9)
            g.fill(Path(ellipseIn: CGRect(x: body.x - 7, y: body.y - 7, width: 14, height: 14)), with: .color(space ? Color(white: 0.92) : gilded))
            // the ground
            var ground = Path()
            switch scene {
            case "mountains":
                ground.addLines([CGPoint(x: 0, y: h), CGPoint(x: 0, y: horizon), CGPoint(x: w * 0.3, y: horizon - h * 0.2), CGPoint(x: w * 0.5, y: horizon - h * 0.05),
                                 CGPoint(x: w * 0.72, y: horizon - h * 0.24), CGPoint(x: w, y: horizon - h * 0.02), CGPoint(x: w, y: h)])
            case "ocean":
                ground.addRect(CGRect(x: 0, y: horizon, width: w, height: h - horizon))
            case "earth":
                ground.addEllipse(in: CGRect(x: -w * 0.5, y: horizon, width: w * 2, height: w * 1.2))
            case "space":
                break
            default:
                ground.move(to: CGPoint(x: 0, y: h))
                ground.addLine(to: CGPoint(x: 0, y: horizon))
                ground.addQuadCurve(to: CGPoint(x: w, y: horizon - h * 0.04), control: CGPoint(x: w * 0.45, y: horizon - h * 0.14))
                ground.addLine(to: CGPoint(x: w, y: h))
            }
            let groundColour = scene == "ocean" ? Color(red: 0.12, green: 0.25, blue: 0.34) : scene == "earth" ? Color(red: 0.16, green: 0.34, blue: 0.5) : Color(red: 0.27, green: 0.35, blue: 0.23)
            g.fill(ground, with: .color(groundColour))
            // the breath: a circle that swells in and settles out
            if let b = breath {
                let rr = min(w, h) * (0.16 + 0.14 * b)
                let c = CGPoint(x: w / 2, y: h * 0.42)
                g.stroke(Path(ellipseIn: CGRect(x: c.x - rr, y: c.y - rr, width: rr * 2, height: rr * 2)), with: .color(.white.opacity(0.75)), lineWidth: 2)
            }
        }
    }
}

/** A colour the app wrote as rgb(r,g,b). */
func colour(_ css: String) -> Color {
    let n = css.split(whereSeparator: { !$0.isNumber }).compactMap { Double($0) }
    guard n.count == 3 else { return .white }
    return Color(red: n[0] / 255, green: n[1] / 255, blue: n[2] / 255)
}

func clock(_ s: Double) -> String {
    let t = Int(max(0, s.rounded()))
    if t >= 3600 { return String(format: "%d:%02d:%02d", t / 3600, t / 60 % 60, t % 60) }
    return String(format: "%d:%02d", t / 60, t % 60)
}
