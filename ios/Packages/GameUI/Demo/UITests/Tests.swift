import XCTest

/// Real touches on the demo: the way through the menu, and the controls while flying.
final class Tests: XCTestCase {
    override func setUp() { continueAfterFailure = false; XCUIDevice.shared.orientation = .landscapeLeft }
    private func open(_ args: String...) -> XCUIApplication { let app = XCUIApplication(); app.launchArguments = args; app.launch(); return app }
    private func keep(_ app: XCUIApplication, _ name: String) { let a = XCTAttachment(screenshot: app.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }

    func testThroughTheMenu() {
        let app = open("-screen", "menu", "-lang", "en")
        // On the iPad they have a line more.
        for name in ["Historical", "Quick fight"] { app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch.tap() }
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Montserrat'")).firstMatch.tap()
        let snow = app.buttons["Snow"].firstMatch
        for _ in 0..<8 where !snow.isHittable { app.scrollViews.element(boundBy: 2).swipeUp(velocity: .slow) }
        keep(app, "options")
        snow.tap()
        app.buttons["Choose your aircraft"].tap()
        app.buttons["Spitfire"].firstMatch.exists ? app.buttons["Spitfire"].firstMatch.tap() : app.buttons.matching(NSPredicate(format: "label CONTAINS 'Spitfire'")).firstMatch.tap()
        app.buttons["Silver"].tap()
        app.buttons["Fly"].tap()
        XCTAssertEqual(app.staticTexts["flown"].label, "FLY quick-montserrat spitfire snow silver")
    }
    func testSettingsChangeTheLanguage() {
        let app = open("-screen", "menu", "-lang", "en")
        app.buttons["Settings"].tap(); app.buttons["Español"].tap()
        XCTAssertTrue(app.staticTexts["Ajustes"].exists || app.staticTexts["Configuración"].exists)
        let invert = app.switches.element(boundBy: 0)
        for _ in 0..<6 where !invert.isHittable { app.swipeUp(velocity: .slow) }
        keep(app, "settings")
        app.buttons["Cerrar"].tap()
        XCTAssertTrue(app.buttons["Medallas"].exists)
    }
    /// Pictures of what is further down in the panels, in the longest language.
    func testPanelsToTheEnd() {
        for page in ["settings", "medals"] {
            let app = open("-screen", "menu", "-lang", "ca", "-page", page)
            let text = page == "settings" ? "Efectes" : "Centurió"
            let list = app.scrollViews.containing(NSPredicate(format: "label CONTAINS %@", text)).firstMatch, first = list.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch, y = first.frame.minY
            print("LISTS", app.frame, app.scrollViews.allElementsBoundByIndex.map(\.frame), first.label, y)
            for i in 1...6 {
                list.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.85)).press(forDuration: 0.05, thenDragTo: list.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.1)))
                if i == 1 { print("MOVED", y, first.frame.minY); XCTAssertLessThan(first.frame.minY, y - 100) }
                let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = "\(page)-\(i)"; a.lifetime = .keepAlways; add(a)
            }
        }
    }
    func testControls() {
        let app = open("-screen", "play", "-lang", "en"), said = app.staticTexts["said"]
        XCTAssertTrue(said.waitForExistence(timeout: 5))
        func tap(_ name: String) { app.descendants(matching: .any)[name].firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
        tap("Missile"); tap("Next enemy"); tap("Cockpit or chase view"); tap("Pause"); tap("Missile")
        sleep(1)
        XCTAssertTrue(said.label.contains("m2 n1 v1 p1"), said.label)
        // The stick, wherever the thumb lands; and still while it is held.
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.6))
        let read = expectation(description: "stick")
        var held = ""
        DispatchQueue.global().asyncAfter(deadline: .now() + 0.1) { read.fulfill() }
        from.press(forDuration: 0.1, thenDragTo: from.withOffset(CGVector(dx: 60, dy: 0)), withVelocity: .fast, thenHoldForDuration: 1)
        held = said.label
        wait(for: [read], timeout: 5)
        XCTAssertTrue(held.contains("r+0.00"), "back in the middle once let go: \(held)")
        keep(app, "controls")
    }
}
