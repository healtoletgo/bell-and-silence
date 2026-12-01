// Home (Practices and Bells, as in the app: a practice opens, a bell strikes), a practice, and the player. Icons are the app's own
// (Assets.xcassets, drawn from src/icons.ts by npm run icons), never the system's.
import SwiftUI


/** The app's wordmark, as Home draws it (styles.css .wordmark, Night): the mark over BELL & SILENCE,
    wide-tracked caps in sand with the ampersand gilded, and MEDITATION TIMER between two rules in
    sage. Montserrat is not on the watch: the system face, expanded, stands in for it. */
struct Wordmark: View {
    var body: some View {
        VStack(spacing: 6) {
            Image("mark").resizable().scaledToFit().frame(height: 30)
            (Text("BELL ").foregroundStyle(Brand.sand)
                + Text("&").foregroundStyle(Brand.gilded)
                + Text(" SILENCE").foregroundStyle(Brand.sand))
                .font(.system(size: 15, weight: .medium).width(.expanded))
                .tracking(3)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            HStack(spacing: 5) {
                Rectangle().frame(width: 10, height: 1).opacity(0.7)
                Text("MEDITATION TIMER").font(.system(size: 8, weight: .medium).width(.expanded)).tracking(2.4)
                Rectangle().frame(width: 10, height: 1).opacity(0.7)
            }
            .foregroundStyle(Brand.sageBrand)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Bell & Silence, meditation timer")
    }
}

struct HomeView: View {
    @EnvironmentObject var library: Library
    /** The row at the top: each new one clicks, as a list does under the crown. */
    @State private var top: String?
    var body: some View {
        NavigationStack {
            // as the app's Home: the mark and the name, which scroll away; then each section, its
            // title held at the top while its rows pass under it, so you know where you are
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 6, pinnedViews: [.sectionHeaders]) {
                    Wordmark().padding(.bottom, 8)
                    if let problem = library.problem { Text(problem).font(.footnote).foregroundStyle(.red) }
                    if let c = library.catalog {
                        Section {
                            ForEach(c.practices) { p in
                                NavigationLink(value: p) {
                                    Row(glyph: "practice", tint: Brand.glyphOther) {
                                        Text(p.name)
                                        Text(clock(p.length)).font(.footnote).foregroundStyle(.secondary)
                                    }
                                }
                                .buttonStyle(.plain)
                            }
                        } header: { SectionTitle("Practices") }
                        Section {
                            // a bell's row strikes it, as on the app's Home
                            ForEach(c.bells) { b in
                                Button {
                                    Sound.shared.play(b.bell, force: b.force, from: library)
                                } label: {
                                    Row(glyph: "bell", tint: Brand.glyphBell) {
                                        Text(b.name)
                                        if !b.notes.isEmpty {
                                            Text(b.notes).font(.footnote).foregroundStyle(.secondary).lineLimit(2)
                                        }
                                    }
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel("Strike \(b.name)")
                            }
                        } header: { SectionTitle("Bells") }
                    } else {
                        // nothing yet: the phone sends them when the app is opened there
                        Text("Open Bell & Silence on your iPhone.").foregroundStyle(.secondary)
                    }
                }
                .padding(.horizontal, 4)
                .scrollTargetLayout()
            }
            // the crown moves row by row, and each row it reaches clicks
            .scrollTargetBehavior(.viewAligned)
            .scrollPosition(id: $top)
            .sensoryFeedback(.selection, trigger: top)
            // under the clock nothing shows: what has scrolled past a held title never shows above it
            .overlay(alignment: .top) {
                GeometryReader { g in
                    Color.black.frame(height: g.safeAreaInsets.top).offset(y: -g.safeAreaInsets.top)
                }
                .allowsHitTesting(false)
            }
            .navigationDestination(for: Practice.self) { p in PracticeView(practice: p) }
        }
    }
}

/** A row on Home: a rounded tile, as the watch draws a list's rows; its glyph first, as the app's rows. */
private struct Row<Content: View>: View {
    let glyph: String
    let tint: Color
    @ViewBuilder let content: Content
    var body: some View {
        HStack(spacing: 10) {
            Image(glyph).resizable().scaledToFit().frame(width: 17, height: 17)
                .foregroundStyle(tint)
                .frame(width: 30, height: 30)
                .background(Brand.glyphGround, in: Circle())
                .overlay(Circle().stroke(Brand.glyphRing, lineWidth: 1))
            VStack(alignment: .leading, spacing: 2) { content }
        }
            .padding(.vertical, 10)
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.white.opacity(0.12), in: RoundedRectangle(cornerRadius: 16))
    }
}

/** A section's title: held at the top while its rows pass under it, on the black they vanish into. */
private struct SectionTitle: View {
    let title: String
    init(_ title: String) { self.title = title }
    var body: some View {
        Text(title)
            .font(.headline)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, 4)
            .padding(.horizontal, 4)
            .background(Color.black)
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
                    Label { Text("Play") } icon: { Image("play") }.frame(maxWidth: .infinity)
                        .foregroundStyle(Brand.buttonInk)
                }
                // the one thing to do here: filled and bright, as the app's Play is at night
                .buttonStyle(.borderedProminent)
                .tint(Brand.button)
            }
            // the column is the screen's width, not its longest line's, so the button is too
            .frame(maxWidth: .infinity, alignment: .leading)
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
                SkyView(scene: player.scene, progress: player.practice.length > 0 ? player.at / player.practice.length : 0, at: player.at, breath: player.breath, stars: stars)
                    .ignoresSafeArea()
                // the practice's words, in the sky above the controls; each fades into the next
                if let text = player.text {
                    Text(text)
                        .font(.footnote)
                        .multilineTextAlignment(.center)
                        .foregroundStyle(.white)
                        .shadow(color: .black.opacity(0.6), radius: 3)
                        .padding(.horizontal, 10)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
                        .padding(.bottom, 70)
                        .id(text)
                        .transition(.opacity)
                }
            }
            .animation(.easeInOut(duration: 1.5), value: player.text)
            .overlay(alignment: .bottom) {
                VStack(spacing: 4) {
                    Button {
                        player.togglePause()
                    } label: {
                        Image(player.state == .playing ? "pause" : "play")
                            .foregroundStyle(Brand.buttonInk)
                    }
                    .accessibilityLabel(player.state == .playing ? "Pause" : "Resume")
                    .disabled(player.state == .complete)
                    .buttonStyle(.borderedProminent)
                    .tint(Brand.button)
                    .frame(width: 56)
                    Text(said).font(.footnote).monospacedDigit().foregroundStyle(.white.opacity(0.85))
                    if let problem = player.problem {
                        Text(problem).font(.caption2).multilineTextAlignment(.center).foregroundStyle(Brand.gilded)
                    }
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
    /** seconds into the practice: the stars drift across at one pace, however long it lasts */
    let at: Double
    let breath: Double?
    let stars: [Star]
    var body: some View {
        Canvas { g, size in
            let w = size.width, h = size.height
            // darkness (a practice with no scene, or one the watch cannot draw): black, and the breath
            if scene == "dark" {
                g.fill(Path(CGRect(origin: .zero, size: size)), with: .color(.black))
                if let b = breath { breathCircle(g, w, h, b) }
                return
            }
            let space = scene == "space" || scene == "earth"
            let p = min(1, max(0, progress))
            // the sky: day to dusk over the practice; in space, the dark
            let top = space ? Color(red: 0.02, green: 0.03, blue: 0.07) : Color(red: 0.16 + 0.1 * p, green: 0.2, blue: 0.36 - 0.12 * p)
            let low = space ? Color(red: 0.06, green: 0.07, blue: 0.15) : Color(red: 0.55 + 0.25 * p, green: 0.5 - 0.1 * p, blue: 0.45 - 0.15 * p)
            g.fill(Path(CGRect(origin: .zero, size: size)), with: .linearGradient(Gradient(colors: [top, low]), startPoint: .zero, endPoint: CGPoint(x: 0, y: h)))
            let horizon = h * 0.72
            // the real stars: tonight's sky from space as the phone sent it, over the whole sky in space, and
            // fitted above the horizon (faint) under a sky
            let skyH = space ? h : horizon
            let half = max(w, skyH) / 2
            let short = min(w, skyH)
            for st in stars {
                // drifting across, the near ones most; off one side, back in at the other
                let span = 2 * half
                let off = CGFloat(st.x) * half + CGFloat(at * st.d) * short + half
                let x: CGFloat = w / 2 - half + (off.truncatingRemainder(dividingBy: span) + span).truncatingRemainder(dividingBy: span)
                let y: CGFloat = skyH / 2 - CGFloat(st.y) * half
                guard x >= 0, x <= w, y >= 0, y <= skyH else { continue }
                let r = CGFloat(max(0.6, st.r * 0.6))
                g.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)),
                       with: .color(st.colour.opacity(st.a * (space ? 1 : 0.45 * (1 - 0.6 * Double(y / skyH))))))
            }
            // the body on its arc
            let a = Double.pi * (1 - p)
            let r = min(w, h) * 0.42
            let body = CGPoint(x: w / 2 + r * cos(a), y: horizon - r * sin(a) * 0.9)
            g.fill(Path(ellipseIn: CGRect(x: body.x - 7, y: body.y - 7, width: 14, height: 14)), with: .color(space ? Color(white: 0.92) : Brand.gilded))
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
            if let b = breath { breathCircle(g, w, h, b) }
        }
    }
    /** The breath: a circle that swells in and settles out. */
    private func breathCircle(_ g: GraphicsContext, _ w: CGFloat, _ h: CGFloat, _ b: Double) {
        let rr = min(w, h) * (0.16 + 0.14 * b)
        let c = CGPoint(x: w / 2, y: h * 0.42)
        g.stroke(Path(ellipseIn: CGRect(x: c.x - rr, y: c.y - rr, width: rr * 2, height: rr * 2)), with: .color(.white.opacity(0.75)), lineWidth: 2)
    }
}


