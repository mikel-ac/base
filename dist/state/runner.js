import { Store } from "./store.js";
/** Crea el estado inicial a partir de un plan generado. */
export function crearRunner(plan, prepSec = 10, prepPrincipalSec = 15, transCalSec = 5) {
    const circ = plan.circuito;
    const vueltas = Math.max(1, circ?.vueltas ?? 1);
    // Un circuito repite el bloque principal `vueltas` veces. Cada paso recuerda
    // en qué vuelta está para poder mostrar "Vuelta 2 de 3" y meter el descanso
    // largo justo al cerrar cada una.
    const principalExpandido = [];
    for (let v = 1; v <= vueltas; v++) {
        for (const a of plan.principal) {
            principalExpandido.push({ bloque: "principal", asignado: a, vuelta: circ ? v : undefined });
        }
    }
    const pasos = [
        ...plan.calentamiento.map((a) => ({ bloque: "calentamiento", asignado: a })),
        ...principalExpandido,
    ];
    return {
        pasos,
        indice: 0,
        fase: pasos.length === 0 ? "fin" : "prep",
        restanteSec: prepSec,
        pausado: false,
        prepSec,
        prepPrincipalSec,
        transCalSec,
        vueltas,
        descansoVueltaSec: circ?.descansoVueltaSec ?? 0,
        modoRepeticiones: circ?.modo === "repeticiones",
        repeticiones: circ?.repeticiones ?? 12,
        workSec: plan.cfg.workSec,
        restSec: plan.cfg.restSec,
        principalSec: 0,
    };
}
function aTrabajo(s, indice) {
    // En modo repeticiones el cronómetro no manda: el paso se cierra cuando el
    // usuario pulsa "Hecho". Dejamos restanteSec a 0 y el TICK no lo toca.
    const esCircuitoReps = s.modoRepeticiones && s.pasos[indice]?.bloque === "principal";
    return {
        estado: { ...s, indice, fase: "trabajo", restanteSec: esCircuitoReps ? 0 : s.workSec },
        efectos: ["AVISO_TRABAJO"],
    };
}
/** Descanso largo al cerrar una vuelta del circuito. */
function aDescansoVuelta(s, indice) {
    if (s.descansoVueltaSec <= 0)
        return aTrabajo(s, indice);
    return {
        estado: { ...s, indice, fase: "descanso-vuelta", restanteSec: s.descansoVueltaSec },
        efectos: ["AVISO_DESCANSO_VUELTA"],
    };
}
/** Preparación (cuenta atrás) al entrar en el bloque principal tras calentar. */
function aPrepPrincipal(s, indice) {
    // Si no hay preparación configurada, saltamos directos al trabajo.
    if (s.prepPrincipalSec <= 0)
        return aTrabajo(s, indice);
    return {
        estado: { ...s, indice, fase: "prep-principal", restanteSec: s.prepPrincipalSec },
        efectos: ["AVISO_PREP_PRINCIPAL"],
    };
}
/** Transición breve (cuenta atrás) entre dos ejercicios de calentamiento. */
function aTransCal(s, indice) {
    // Si no hay transición configurada, saltamos directos al siguiente.
    if (s.transCalSec <= 0)
        return aTrabajo(s, indice);
    return {
        estado: { ...s, indice, fase: "transicion-cal", restanteSec: s.transCalSec },
        efectos: ["AVISO_TRANS_CAL"],
    };
}
/** ¿El paso `indice` inaugura el bloque principal viniendo de calentamiento? */
function entraEnPrincipal(s, indice) {
    const previo = s.pasos[indice - 1];
    const actual = s.pasos[indice];
    return !!previo && previo.bloque === "calentamiento" && !!actual && actual.bloque === "principal";
}
function aFin(s) {
    return { estado: { ...s, fase: "fin", restanteSec: 0, pausado: false }, efectos: ["AVISO_FIN"] };
}
/** Qué toca al agotarse el tiempo de la fase actual. */
function siguienteFase(s) {
    const esUltimo = s.indice >= s.pasos.length - 1;
    switch (s.fase) {
        case "prep":
            return aTrabajo(s, 0);
        case "prep-principal":
            return aTrabajo(s, s.indice);
        case "transicion-cal":
            return aTrabajo(s, s.indice);
        case "descanso-vuelta":
            return aTrabajo(s, s.indice);
        case "trabajo":
            if (esUltimo)
                return aFin(s);
            // Al cruzar al bloque principal se intercala la preparación larga.
            if (entraEnPrincipal(s, s.indice + 1))
                return aPrepPrincipal(s, s.indice + 1);
            // Entre dos ejercicios de calentamiento: transición breve (cuenta atrás).
            if (s.pasos[s.indice]?.bloque === "calentamiento")
                return aTransCal(s, s.indice + 1);
            // Cierre de vuelta: si el siguiente paso pertenece a otra vuelta, toca
            // el descanso largo en vez del corto de entre ejercicios.
            {
                const actual = s.pasos[s.indice];
                const proximo = s.pasos[s.indice + 1];
                if (actual?.vuelta && proximo?.vuelta && proximo.vuelta !== actual.vuelta) {
                    return aDescansoVuelta(s, s.indice + 1);
                }
            }
            // En modo repeticiones no hay descanso cronometrado entre ejercicios.
            if (s.modoRepeticiones && s.pasos[s.indice]?.bloque === "principal")
                return aTrabajo(s, s.indice + 1);
            if (s.restSec <= 0)
                return aTrabajo(s, s.indice + 1);
            return {
                estado: { ...s, fase: "descanso", restanteSec: s.restSec, indice: s.indice + 1 },
                efectos: ["AVISO_DESCANSO"],
            };
        case "descanso":
            return aTrabajo(s, s.indice);
        case "fin":
            return { estado: s, efectos: [] };
    }
}
/** Transición pura: estado + evento → nuevo estado + efectos. */
export function reducirRunner(s, ev) {
    if (s.fase === "fin")
        return { estado: s, efectos: [] };
    switch (ev.tipo) {
        case "PAUSAR":
            return { estado: { ...s, pausado: true }, efectos: [] };
        case "REANUDAR":
            return { estado: { ...s, pausado: false }, efectos: [] };
        case "TERMINAR":
            return aFin(s);
        case "SALTAR": {
            // Desde prep o trabajo: pasa al siguiente ejercicio (o fin).
            // Desde descanso, prep-principal o transición: entra ya al que esperaba.
            if (s.fase === "descanso" || s.fase === "prep-principal" || s.fase === "transicion-cal" || s.fase === "descanso-vuelta")
                return aTrabajo(s, s.indice);
            const esUltimo = s.indice >= s.pasos.length - 1;
            if (s.fase === "trabajo" && esUltimo)
                return aFin(s);
            const proximo = s.fase === "prep" ? 0 : s.indice + 1;
            // Si al saltar cruzamos al bloque principal, respeta la preparación.
            if (entraEnPrincipal(s, proximo))
                return aPrepPrincipal(s, proximo);
            return aTrabajo(s, proximo);
        }
        case "TICK": {
            if (s.pausado)
                return { estado: s, efectos: [] };
            // Reloj del bloque principal (trabajo y descansos, no la preparación).
            const enPrincipal = s.pasos[s.indice]?.bloque === "principal" &&
                (s.fase === "trabajo" || s.fase === "descanso" || s.fase === "descanso-vuelta");
            if (enPrincipal)
                s = { ...s, principalSec: (s.principalSec ?? 0) + 1 };
            // Modo repeticiones: el ejercicio no se cierra por tiempo, sino cuando
            // el usuario pulsa "Hecho". El reloj sigue latiendo (para el total de
            // la sesión) pero no hace avanzar la fase.
            if (s.modoRepeticiones && s.fase === "trabajo" && s.pasos[s.indice]?.bloque === "principal") {
                return { estado: s, efectos: [] };
            }
            const restante = s.restanteSec - 1;
            if (restante > 0) {
                // Cuenta atrás audible: tic en 3, 2 y 1, para seguir la sesión
                // sin mirar la pantalla. El cambio de fase ya suena distinto.
                const efectos = restante <= 3 ? ["AVISO_CUENTA"] : [];
                return { estado: { ...s, restanteSec: restante }, efectos };
            }
            return siguienteFase(s);
        }
    }
}
/** Contrato de estado de la pantalla Sesión (§11.4), envuelto en un Store. */
export class RunnerStore extends Store {
    constructor(plan, prepSec = 10, estadoInicial) {
        super(estadoInicial ?? crearRunner(plan, prepSec));
    }
    /**
     * Despacha un evento y devuelve los efectos para que la UI los ejecute
     * (sonar el beep con SU volumen, vibrar, etc.).
     */
    despachar(ev) {
        const { estado, efectos } = reducirRunner(this.obtener(), ev);
        this.reemplazar(estado);
        return efectos;
    }
}
