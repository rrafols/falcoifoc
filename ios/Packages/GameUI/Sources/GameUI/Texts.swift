// Texts that the web game doesn't have. They belong in combat/src/lang; until they are there, their translations are here.
import Core
import Foundation

private let extra: [String: (ca: String, es: String)] = [
    "Close": ("Tanca", "Cerrar"),
    "Effects": ("Efectes", "Efectos"),
    "Language": ("Idioma", "Idioma"),
    "Stick on the right": ("Palanca a la dreta", "Palanca a la derecha"),
    "Automatic fire": ("Foc automàtic", "Fuego automático"),
    "The guns fire by themselves while an enemy is right in front. Only with your fingers.": ("Les metralladores disparen soles quan tens un enemic just al davant. Només amb els dits.", "Las ametralladoras disparan solas cuando tienes un enemigo justo delante. Solo con los dedos."),
    "Size of the controls": ("Mida dels controls", "Tamaño de los controles"),
    "Visibility of the controls": ("Visibilitat dels controls", "Visibilidad de los controles"),
    "Vibration": ("Vibració", "Vibración"),
    "Steer by tilting": ("Dirigeix inclinant el dispositiu", "Dirigir inclinando el dispositivo"),
    "Hold the device as you like when you start: that is level flight.": ("Agafa el dispositiu com vulguis en començar: aquesta serà la posició de vol recte.", "Sujeta el dispositivo como quieras al empezar: esa será la posición de vuelo recto."),
    "Credits": ("Crèdits", "Créditos"),
    "Version {v}": ("Versió {v}", "Versión {v}"),
    "Left thumb anywhere on the left: a stick to steer. Right thumb: fire, and slide it to aim finely.": ("Polze esquerre a qualsevol lloc de l’esquerra: una palanca per dirigir. Polze dret: foc, i llisca’l per apuntar amb precisió.", "Pulgar izquierdo en cualquier lugar de la izquierda: una palanca para dirigir. Pulgar derecho: fuego, y deslízalo para apuntar con precisión."),
    "Right thumb anywhere on the right: a stick to steer. Left thumb: fire, and slide it to aim finely.": ("Polze dret a qualsevol lloc de la dreta: una palanca per dirigir. Polze esquerre: foc, i llisca’l per apuntar amb precisió.", "Pulgar derecho en cualquier lugar de la derecha: una palanca para dirigir. Pulgar izquierdo: fuego, y deslízalo para apuntar con precisión."),
    "Controller: left stick to steer, R2 fire, A missile, L2 boost, L1 brake, X next enemy, Y view.": ("Comandament: palanca esquerra per dirigir, R2 foc, A míssil, L2 turbo, L1 fre, X següent enemic, Y vista.", "Mando: palanca izquierda para dirigir, R2 fuego, A misil, L2 turbo, L1 freno, X siguiente enemigo, Y vista."),
    "Keyboard: arrows to steer, Space fire, F missile, W boost, S brake, Tab next enemy, C view, P pause.": ("Teclat: fletxes per dirigir, Espai foc, F míssil, W turbo, S fre, Tab següent enemic, C vista, P pausa.", "Teclado: flechas para dirigir, Espacio fuego, F misil, W turbo, S freno, Tab siguiente enemigo, C vista, P pausa."),
    "Locked": ("Tancat", "Cerrado"),
    "Loading the terrain": ("S’està carregant el terreny", "Cargando el terreno"),
    "No connection. The terrain will be simpler.": ("Sense connexió. El terreny serà més senzill.", "Sin conexión. El terreno será más sencillo."),
    "Turn back! {n}": ("Gira cua! {n}", "¡Da la vuelta! {n}"),
    "Tap again to lose this campaign": ("Torna a tocar per perdre aquesta campanya", "Toca otra vez para perder esta campaña"),
    "Done for today; you can try again": ("Avui ja l’has fet; pots tornar-hi", "Hoy ya lo has hecho; puedes repetirlo"),
    "Ends today at midnight (UTC)": ("S’acaba avui a mitjanit (UTC)", "Termina hoy a medianoche (UTC)"),
    "Steering stick": ("Palanca de direcció", "Palanca de dirección"),
    "Health": ("Estat", "Estado"),
]

/// Like `t`, but also finds the texts above.
func ui(_ text: String, _ values: [String: Any] = [:]) -> String {
    let found = t(text)
    guard found == text, Language.current != .en, let more = extra[text] else { return values.isEmpty ? found : t(text, values) }
    var out = Language.current == .ca ? more.ca : more.es
    for (k, v) in values { out = out.replacingOccurrences(of: "{\(k)}", with: "\(v)") }
    return out
}
/// English texts of this package without a translation in Core, with proposals (for the tests and the report).
var textsToAdd: [String: (ca: String, es: String)] { extra }

/// 12,345 or 12.345, always grouped, as in the web game.
func number(_ n: Int) -> String {
    let digits = Array(String(abs(n))), dot: Character = Language.current == .en ? "," : "."
    var out = n < 0 ? "−" : ""
    for (i, c) in digits.enumerated() {
        if i > 0, (digits.count - i) % 3 == 0 { out.append(dot) }
        out.append(c)
    }
    return out
}

/// 1.5 or 1,5; `whole`: 3 instead of 3.0.
func decimal(_ v: Float, whole: Bool = false) -> String {
    let n = Int((v * 10).rounded())
    return whole && n % 10 == 0 ? "\(n / 10)" : "\(n / 10)\(Language.current == .en ? "." : ",")\(abs(n % 10))"
}

/// The web's credits with their links as Markdown.
func markdown(_ html: String) -> AttributedString {
    let text = html.replacing(#/<a href="([^"]*)"[^>]*>(.*?)</a>/#) { "[\($0.output.2)](\($0.output.1))" }.replacing(#/</?b>/#, with: "**")
    return (try? AttributedString(markdown: String(text))) ?? AttributedString(html)
}
let creditsText = "Ground photos: PNOA and the 1956–57 aerial survey, CC BY 4.0 scne.es (IGN Spain). 3D city of Barcelona: © ICGC. Street lights: © <a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\" rel=\"noopener\">OpenStreetMap</a> contributors. Elevation: <a href=\"https://mapterhorn.com/attribution\" target=\"_blank\" rel=\"noopener\">© Mapterhorn</a>, corrected in a few places with © ICGC (CC BY 4.0)."
