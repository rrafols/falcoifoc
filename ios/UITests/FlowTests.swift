import XCTest

/// Real touches on the whole app: from the menu to a battle and back.
final class FlowTests: XCTestCase {
    override func setUp() { continueAfterFailure = false; XCUIDevice.shared.orientation = .landscapeLeft }
    private func keep(_ app: XCUIApplication, _ name: String) { let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
    private func tap(_ app: XCUIApplication, _ name: String) { app.descendants(matching: .any)[name].firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }

    func testFlyPauseAndQuit() {
        let app = XCUIApplication()
        app.launchArguments = ["-lang", "en"]
        app.launch()
        let title = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Falcó & Foc'")).firstMatch
        XCTAssertTrue(title.waitForExistence(timeout: 10))
        keep(app, "title")
        title.tap()
        XCTAssertTrue(app.buttons["Choose your aircraft"].waitForExistence(timeout: 5))
        app.buttons["Choose your aircraft"].tap()
        app.buttons["Fly"].tap()
        let pause = app.descendants(matching: .any)["Pause"].firstMatch
        XCTAssertTrue(pause.waitForExistence(timeout: 60), "the battle starts")
        sleep(2)
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.65))
        from.press(forDuration: 0.1, thenDragTo: from.withOffset(CGVector(dx: 60, dy: 20)), withVelocity: .fast, thenHoldForDuration: 2)
        keep(app, "turning")
        tap(app, "Pause")
        let resume = app.buttons["Continue"].firstMatch
        XCTAssertTrue(resume.waitForExistence(timeout: 5), app.buttons.allElementsBoundByIndex.map(\.label).joined(separator: ", "))
        keep(app, "paused")
        app.buttons["Photo mode"].tap()
        XCTAssertTrue(app.buttons["Save the picture"].waitForExistence(timeout: 5))
        let middle = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4))
        middle.press(forDuration: 0.05, thenDragTo: middle.withOffset(CGVector(dx: 160, dy: 30)))
        sleep(1)
        keep(app, "photo mode")
        app.buttons["Close"].tap()
        XCTAssertTrue(resume.waitForExistence(timeout: 5))
        resume.tap()
        XCTAssertTrue(pause.waitForExistence(timeout: 5))
        // Out of the app and back: the battle waits.
        XCUIDevice.shared.press(.home)
        sleep(1)
        app.activate()
        XCTAssertTrue(resume.waitForExistence(timeout: 5), "paused when it comes back")
        let quit = app.buttons.matching(NSPredicate(format: "label == 'Choose a battle'")).firstMatch
        XCTAssertTrue(quit.exists, app.buttons.allElementsBoundByIndex.map(\.label).joined(separator: ", "))
        quit.tap()
        XCTAssertTrue(app.buttons["Fly"].waitForExistence(timeout: 5) || app.buttons["Choose your aircraft"].waitForExistence(timeout: 5))
        keep(app, "menu again")
    }

    /// A battle that flies by itself until it has shot something down, and then that again.
    func testReplay() {
        let app = XCUIApplication()
        app.launchArguments = ["-lang", "en", "-battle", "pedraforca", "-pilot", "YES"]
        app.launch()
        let pause = app.descendants(matching: .any)["Pause"].firstMatch, replay = app.buttons["Watch the last kill"].firstMatch, resume = app.buttons["Continue"].firstMatch
        XCTAssertTrue(pause.waitForExistence(timeout: 60))
        for _ in 0..<6 where !replay.exists {
            sleep(8)
            tap(app, "Pause")
            XCTAssertTrue(resume.waitForExistence(timeout: 5))
            if !replay.exists { resume.tap() }
        }
        XCTAssertTrue(replay.exists, "a kill to look at again")
        replay.tap()
        XCTAssertTrue(app.buttons["Save the picture"].waitForExistence(timeout: 5))
        sleep(2)
        keep(app, "replay")
        sleep(1)
        keep(app, "replay, later")
        app.buttons["Close"].tap()
        XCTAssertTrue(replay.waitForExistence(timeout: 5), "back to the pause")
    }
}
