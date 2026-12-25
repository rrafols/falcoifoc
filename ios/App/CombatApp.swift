import Core
import GameUI
import SwiftUI

@main struct CombatApp: App {
    @State private var model = AppModel()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            RootView(model: model)
                .statusBarHidden()
                .persistentSystemOverlays(.hidden)
                // Thumbs near the edges steer; they don't open the control centre or leave the app.
                .defersSystemGestures(on: .all)
                .preferredColorScheme(.dark)
                .task { await model.start() }
        }
        .onChange(of: phase) { _, new in if new != .active { model.pause() } }
    }
}

struct RootView: View {
    let model: AppModel

    var body: some View {
        ZStack {
            Color.black
            // The same view all the time, so that the drawable isn't made again for every battle.
            MetalView(model: model)
            switch model.stage {
            case .title:
                TitleView { model.enter() }
            case .menu:
                MenuView(career: model.career, settings: model.settings, page: model.page, aircraft: { plane, paint in AnyView(PlanePicture(model: model, plane: plane, paint: paint, own: model.career.own)) }, play: { model.play($0) })
            case .loading(let choice):
                LoadingView(choice: choice, daily: model.career.daily.battle, progress: model.progress, offline: model.offline)
            case .playing:
                GameScreen(model: model)
            case .failed(let why):
                ContentUnavailableView("Metal", systemImage: "exclamationmark.triangle", description: Text(why))
            }
        }
        .ignoresSafeArea()
    }
}

/// The aircraft with its paint; until it has been drawn, the picture of the menu.
struct PlanePicture: View {
    let model: AppModel, plane: PlaneID, paint: Paint, own: OwnPaint
    @State private var image: UIImage?
    private struct Wanted: Equatable { var plane: PlaneID, paint: Paint, own: OwnPaint?, size: CGSize }
    var body: some View {
        GeometryReader { g in
            ZStack {
                if let image { Image(uiImage: image).resizable().scaledToFill().frame(width: g.size.width, height: g.size.height).clipShape(RoundedRectangle(cornerRadius: 16)) }
                else { PlanePhoto(plane: plane) }
            }
            .frame(width: g.size.width, height: g.size.height)
            .task(id: Wanted(plane: plane, paint: paint, own: paint == .own ? own : nil, size: g.size)) {
                // Sliding over the numbers doesn't make a picture of each.
                if image != nil { try? await Task.sleep(for: .milliseconds(200)) }
                guard !Task.isCancelled, let i = await model.picture(plane, paint, width: Int(g.size.width * 2), height: Int(g.size.height * 2)), !Task.isCancelled else { return }
                image = i
            }
        }
    }
}

/// The instruments, the controls, and whatever is over them.
struct GameScreen: View {
    let model: AppModel

    var body: some View {
        GeometryReader { g in
            if let studio = model.studio {
                StudioView(replay: studio.isReplay, playing: model.studioPlays, turn: { studio.turn($0, $1, scale: $2) }, play: { model.studioPlays.toggle() }, save: { model.photograph() }, close: { model.closeStudio() })
            } else {
            ZStack {
                HUDView(frame: model.frame, size: g.size, settings: model.settings, map: model.map, credits: model.credits)
                if let game = model.game {
                    if let result = game.result, let choice = model.choice {
                        ResultView(result: result, choice: choice, career: model.career, settings: model.settings, again: model.canRepeat ? { model.play(choice) } : nil, replay: model.hasReplay ? { model.openReplay() } : nil, menu: { model.leave() })
                    } else if model.paused {
                        PauseView(hud: model.frame.hud, settings: model.settings, resume: { model.resume() }, restart: model.canRepeat ? { model.restart() } : nil, photo: { model.openPhoto() }, replay: model.hasReplay ? { model.openReplay() } : nil, quit: { model.leave() })
                    } else if let offer = model.offer {
                        UpgradeView(wave: model.frame.hud.wave, offer: offer, levels: Dictionary(uniqueKeysWithValues: offer.map { ($0.id, game.level(of: $0)) })) { model.choose($0) }
                    } else {
                        ControlsView(input: model.input, hud: model.frame.hud)
                    }
                }
            }
            }
        }
        .ignoresSafeArea()
        .sheet(item: Binding(get: { model.photo }, set: { model.photo = $0 })) { ShareSheet(image: $0.image) }
    }
}

/// Save, send or print a photo.
struct ShareSheet: UIViewControllerRepresentable {
    let image: UIImage
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: [image], applicationActivities: nil) }
    func updateUIViewController(_ c: UIActivityViewController, context: Context) {}
}
