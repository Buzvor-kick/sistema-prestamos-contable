let db;
// CRÍTICO: Debe apuntar a la MISMA base de datos que script.js para que el sistema esté sincronizado
const request = indexedDB.open("SistemaPrestamosContableDB", 1);

request.onupgradeneeded = (e) => {
    db = e.target.result;
    if (!db.objectStoreNames.contains("prestamos")) {
        db.createObjectStore("prestamos", { keyPath: "id", autoIncrement: true });
    }
    if (!db.objectStoreNames.contains("gastos")) {
        db.createObjectStore("gastos", { keyPath: "id", autoIncrement: true });
    }
};

request.onsuccess = (e) => {
    db = e.target.result;
    console.log("Sistema de Ahorros conectado");
    mostrarAhorros();
};

// ==========================================
// GUARDAR REGISTRO DE AHORRO
// ==========================================
document.getElementById('ahorroForm').addEventListener('submit', (e) => {
    e.preventDefault();

    const registro = {
        dni: document.getElementById('dni').value.trim(),
        nombre: document.getElementById('nombre').value.trim().toUpperCase(),
        apellido: document.getElementById('apellido').value.trim().toUpperCase(),
        fechaInicio: document.getElementById('fechaInicioAhorro')?.value || new Date().toISOString().split('T')[0],
        ahorroAcumulado: 0,
        historial: [], 
        categoria: 'AHORRO'
    };

    const transaction = db.transaction(["prestamos"], "readwrite");
    const store = transaction.objectStore("prestamos");
    
    store.add(registro).onsuccess = () => {
        document.getElementById('ahorroForm').reset();
        mostrarAhorros();
        alert("Cuenta de ahorro abierta con éxito.");
    };
});

// ==========================================
// MOSTRAR DATOS EN LA TABLA
// ==========================================
function mostrarAhorros(filtro = "") {
    const cuerpo = document.getElementById('tablaAhorros');
    if (!cuerpo) return;
    cuerpo.innerHTML = "";

    let totalCaja = 0;
    let numAhorradores = 0;

    const transaction = db.transaction(["prestamos"], "readonly");
    const store = transaction.objectStore("prestamos");
    
    store.openCursor(null, "prev").onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
            const a = cursor.value;
            if (a.categoria === 'AHORRO') {
                totalCaja += a.ahorroAcumulado;
                numAhorradores++;

                const busqueda = `${a.dni} ${a.nombre} ${a.apellido}`.toLowerCase();
                if (busqueda.includes(filtro.toLowerCase())) {
                    
                    const filaPrincipal = document.createElement('tr');
                    filaPrincipal.innerHTML = `
                        <td><strong>${a.dni}</strong></td>
                        <td onclick="verDetalleAhorro(${a.id})" style="cursor:pointer; color: #10b981; font-weight: bold;">
                            ${a.nombre} ${a.apellido} <i class="fas fa-book"></i>
                        </td>
                        <td style="color: #10b981; font-weight: bold; font-size: 1.1em;">S/ ${a.ahorroAcumulado.toFixed(2)}</td>
                        <td>
                            <button onclick="abonarAhorro(${a.id})" class="btn-cobrar" style="background: #10b981; margin-right: 5px;">
                                <i class="fas fa-plus"></i> Abonar
                            </button>
                            <button onclick="retirarAhorro(${a.id})" class="btn-cobrar" style="background: #ef4444; margin-right: 5px;">
                                <i class="fas fa-minus"></i> Retirar
                            </button>
                            <button onclick="editarAhorrador(${a.id})" class="btn-cobrar" style="background: #f59e0b; margin-right: 5px; color: white;">
                                <i class="fas fa-edit"></i> Editar
                            </button>
                            <button onclick="borrarAhorrador(${a.id})" style="background:transparent; border:none; color:#dc2626; cursor:pointer; font-size:16px;">
                                <i class="fas fa-trash-alt"></i>
                            </button>
                        </td>
                    `;
                    cuerpo.appendChild(filaPrincipal);

                    // --- LIBRETA DIARIA ---
                    const filaLibreta = document.createElement('tr');
                    filaLibreta.id = `historial-ahorro-${a.id}`;
                    filaLibreta.style.display = "none";
                    
                    let htmlLibreta = "";
                    let fInicio = new Date((a.fechaInicio || a.fecha) + "T12:00:00");
                    let fHoy = new Date();
                    fHoy.setHours(12, 0, 0, 0);
                    
                    let tempDate = new Date(fInicio);
                    while (tempDate <= fHoy) {
                        let fStr = tempDate.toISOString().split('T')[0];
                        let movimientos = (a.historial || []).filter(h => h.fecha === fStr);
                        let detalleMov = "";
                        
                        if (movimientos.length > 0) {
                            movimientos.forEach(m => {
                                detalleMov += `<span style="color:${m.tipo === 'ABONO' ? 'green' : 'red'}; margin-left:15px; font-weight:500;">
                                    ${m.tipo}: S/ ${m.monto.toFixed(2)}
                                </span>`;
                            });
                        }

                        htmlLibreta += `
                            <div style="display:flex; justify-content:space-between; padding:10px 20px; border-bottom:1px solid #eee; background:${movimientos.length > 0 ? '#f0fdf4' : '#fef2f2'}">
                                <span>${movimientos.length > 0 ? '✅' : '❌'} ${fStr}</span>
                                <span>${detalleMov || '<b style="color:#94a3b8">SIN ACTIVIDAD</b>'}</span>
                            </div>`;
                        tempDate.setDate(tempDate.getDate() + 1);
                    }

                    filaLibreta.innerHTML = `
                        <td colspan="4" style="padding:0; border: 1px solid #ccc;">
                            <div style="background:#065f46; color:white; padding:8px 15px; font-size:12px; font-weight:bold;">MOVIMIENTOS DE LA CUENTA</div>
                            ${htmlLibreta}
                        </td>`;
                    cuerpo.appendChild(filaLibreta);
                }
            }
            cursor.continue();
        } else {
            // Actualiza los totales en pantalla
            if(document.getElementById('totalAhorradoGlobal')) {
                document.getElementById('totalAhorradoGlobal').innerText = `S/ ${totalCaja.toFixed(2)}`;
            }
            if(document.getElementById('numAhorradores')) {
                document.getElementById('numAhorradores').innerText = numAhorradores;
            }
        }
    };
}

// ==========================================
// EDITAR DATOS DEL AHORRADOR (NUEVA FUNCIÓN)
// ==========================================
function editarAhorrador(id) {
    const tx = db.transaction(["prestamos"], "readwrite");
    const store = tx.objectStore("prestamos");

    store.get(id).onsuccess = (e) => {
        const a = e.target.result;
        if (!a) return;

        let nDni = prompt("Modificar DNI:", a.dni);
        if (nDni === null) return;
        let nNombre = prompt("Modificar NOMBRE:", a.nombre);
        if (nNombre === null) return;
        let nApellido = prompt("Modificar APELLIDO:", a.apellido);
        if (nApellido === null) return;
        let nMonto = prompt("Modificar SALDO ACUMULADO (S/):", a.ahorroAcumulado);
        if (nMonto === null) return;

        a.dni = nDni.trim();
        a.nombre = nNombre.trim().toUpperCase();
        a.apellido = nApellido.trim().toUpperCase();
        a.ahorroAcumulado = parseFloat(nMonto) || 0;

        store.put(a).onsuccess = () => {
            alert("✏️ Datos del ahorrador actualizados.");
            mostrarAhorros();
        };
    };
}

// ==========================================
// FUNCIONES DE ABONO Y RETIRO
// ==========================================
function abonarAhorro(id) {
    const monto = parseFloat(prompt("Monto a depositar:"));
    if (isNaN(monto) || monto <= 0) return;
    const fecha = prompt("Fecha:", new Date().toISOString().split('T')[0]);
    if (!fecha) return;
    const tx = db.transaction(["prestamos"], "readwrite");
    const store = tx.objectStore("prestamos");
    store.get(id).onsuccess = (e) => {
        const a = e.target.result;
        a.ahorroAcumulado += monto;
        if (!a.historial) a.historial = [];
        a.historial.push({ tipo: 'ABONO', monto: monto, fecha: fecha });
        store.put(a).onsuccess = () => { alert("Depósito registrado."); mostrarAhorros(); };
    };
}

function retirarAhorro(id) {
    const tx = db.transaction(["prestamos"], "readwrite");
    const store = tx.objectStore("prestamos");
    store.get(id).onsuccess = (e) => {
        const a = e.target.result;
        const monto = parseFloat(prompt(`Monto a retirar (Saldo: S/ ${a.ahorroAcumulado.toFixed(2)}):`));
        if (isNaN(monto) || monto <= 0 || monto > a.ahorroAcumulado) return alert("Saldo insuficiente.");
        const fecha = prompt("Fecha:", new Date().toISOString().split('T')[0]);
        if (!fecha) return;
        a.ahorroAcumulado -= monto;
        if (!a.historial) a.historial = [];
        a.historial.push({ tipo: 'RETIRO', monto: monto, fecha: fecha });
        store.put(a).onsuccess = () => { alert("Retiro registrado."); mostrarAhorros(); };
    };
}

// ==========================================
// BORRAR AHORRADOR
// ==========================================
function borrarAhorrador(id) {
    if (!confirm("¿ESTÁS SEGURO? Esto eliminará toda la información del ahorrador y su historial. Esta acción no se puede deshacer.")) {
        return;
    }
    const tx = db.transaction(["prestamos"], "readwrite");
    const store = tx.objectStore("prestamos");
    store.delete(id).onsuccess = () => {
        alert("Ahorrador eliminado correctamente.");
        mostrarAhorros(); 
    };
    store.onerror = (e) => { alert("Hubo un error al intentar borrar el ahorrador."); };
}

// ==========================================
// VER DETALLES Y MODAL
// ==========================================
function verDetalleAhorro(id) {
    const tx = db.transaction("prestamos", "readonly");
    const store = tx.objectStore("prestamos");
    
    store.get(id).onsuccess = (e) => {
        const a = e.target.result;
        const modal = document.getElementById('modalDetalle');
        const contenido = document.getElementById('contenidoDetalle');
        
        let historialHtml = '<ul style="list-style:none; padding:0;">';
        if (a.historial && a.historial.length > 0) {
            a.historial.forEach((h, index) => {
                historialHtml += `<li style="border-bottom:1px solid #eee; padding:5px; display:flex; justify-content:space-between; align-items:center;">
                    <span><strong>${h.fecha}:</strong> ${h.tipo} S/ ${h.monto.toFixed(2)}</span>
                    <button onclick="editarAbono(${a.id}, ${index}, ${h.monto}, '${h.tipo}')" style="background:#3b82f6; color:white; border:none; padding:4px 8px; border-radius:4px; cursor:pointer;">
                        <i class="fas fa-edit"></i>
                    </button>
                </li>`;
            });
        } else {
            historialHtml += '<li>No hay movimientos registrados.</li>';
        }
        historialHtml += '</ul>';

        contenido.innerHTML = `
            <p><strong>Cliente:</strong> ${a.nombre} ${a.apellido}</p>
            <p><strong>DNI:</strong> ${a.dni}</p>
            <p><strong>Saldo Actual:</strong> S/ ${a.ahorroAcumulado.toFixed(2)}</p>
            <hr>
            <p><strong>Historial de Movimientos:</strong></p>
            ${historialHtml}
        `;
        
        modal.style.display = 'block';
    };
}

// ==========================================
// EDITAR ABONO/RETIRO DEL HISTORIAL
// ==========================================
function editarAbono(id, index, montoActual, tipo) {
    let nuevoMonto = prompt(`Ingresa el nuevo monto para este ${tipo}:`, montoActual);
    if (nuevoMonto === null) return;
    nuevoMonto = parseFloat(nuevoMonto);
    if (isNaN(nuevoMonto) || nuevoMonto < 0) return alert("Monto no válido.");

    const tx = db.transaction(["prestamos"], "readwrite");
    const store = tx.objectStore("prestamos");
    store.get(id).onsuccess = (e) => {
        let a = e.target.result;
        let montoOriginal = a.historial[index].monto;
        
        let diferencia = nuevoMonto - montoOriginal;
        
        if (tipo === 'ABONO') {
            a.ahorroAcumulado += diferencia;
        } else if (tipo === 'RETIRO') {
            a.ahorroAcumulado -= diferencia;
        }

        a.historial[index].monto = nuevoMonto;
        
        store.put(a).onsuccess = () => {
            alert("Movimiento actualizado.");
            cerrarModal();
            mostrarAhorros();
        };
    };
}

function cerrarModal() {
    const modal = document.getElementById('modalDetalle');
    if (modal) modal.style.display = 'none';
}

function toggleHistorialAhorro(id) {
    const el = document.getElementById(`historial-ahorro-${id}`);
    if (el) el.style.display = (el.style.display === "none") ? "table-row" : "none";
}

if(document.getElementById('buscadorAhorro')) {
    document.getElementById('buscadorAhorro').addEventListener('input', (e) => mostrarAhorros(e.target.value));
}