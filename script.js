let db;
const request = indexedDB.open("SistemaPrestamosContableDB", 1);

// ==========================================
// FUNCIÓN PARA OBTENER LA FECHA LOCAL EXACTA (PERÚ)
// ==========================================
function obtenerFechaLocal() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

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
    mostrarPrestamos();
    
    // Inicializar el filtro de fecha del cierre de caja con el día de hoy
    const filtroCaja = document.getElementById('fechaFiltroCaja');
    if (filtroCaja) {
        if (!filtroCaja.value) filtroCaja.value = obtenerFechaLocal();
        // Escuchar cuando el usuario cambie la fecha en el calendario
        filtroCaja.addEventListener('change', (evt) => {
            calcularCobranzaDiaria(evt.target.value);
        });
    }
    
    // Ejecutar el cálculo inicial de caja
    calcularCobranzaDiaria();
};

request.onerror = (e) => console.error("Error al abrir DB:", e.target.error);

// ==========================================
// REGISTRAR PRÉSTAMO
// ==========================================
const loanForm = document.getElementById('loanForm');
if (loanForm) {
    loanForm.addEventListener('submit', (e) => {
        e.preventDefault();
        
        const monto = parseFloat(document.getElementById('monto').value) || 0;
        const porcentajeInteres = parseFloat(document.getElementById('interes').value) || 0;
        const totalPagar = monto + (monto * (porcentajeInteres / 100));
        
        let fechaInput = document.getElementById('fechaManual')?.value;
        if (!fechaInput) fechaInput = obtenerFechaLocal();

        const registro = {
            codigo: document.getElementById('dni').value.trim(),
            nombre: document.getElementById('nombre').value.trim().toUpperCase(),
            apellido: document.getElementById('apellido').value.trim().toUpperCase(),
            telefono: document.getElementById('telefono').value.trim(),
            montoBase: monto,
            interes: porcentajeInteres,
            totalInicial: totalPagar,
            saldoPendiente: totalPagar,
            frecuencia: document.getElementById('frecuencia') ? document.getElementById('frecuencia').value : 'Diario',
            fecha: fechaInput,
            historial: [],
            estado: 'ACTIVO',
            categoria: 'PRESTAMO'
        };

        const tx = db.transaction(["prestamos"], "readwrite");
        tx.objectStore("prestamos").add(registro).onsuccess = () => {
            loanForm.reset();
            mostrarPrestamos();
            calcularCobranzaDiaria(); // <-- ACTUALIZA CAJA
            alert("Préstamo registrado exitosamente.");
        };
    });
}

// ==========================================
// MOSTRAR PRÉSTAMOS
// ==========================================
function mostrarPrestamos(filtro = "") {
    const tbody = document.getElementById('tablaCuerpo');
    if (!tbody) return;
    tbody.innerHTML = "";

    let totalCalle = 0;
    let prestamosActivos = 0;

    const tx = db.transaction(["prestamos"], "readonly");
    const store = tx.objectStore("prestamos");
    
    store.openCursor(null, "prev").onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
            const p = cursor.value;
            
            if (p.categoria !== 'AHORRO') {
                const nombreCompleto = `${p.nombre || ''} ${p.apellido || ''}`;
                const busqueda = `${p.codigo || ''} ${nombreCompleto}`.toLowerCase();
                
                if (busqueda.includes(filtro.toLowerCase())) {
                    const saldoNum = parseFloat(p.saldoPendiente) || 0;
                    const totalNum = parseFloat(p.totalInicial) || 0;

                    if (saldoNum > 0) {
                        totalCalle += saldoNum;
                        prestamosActivos++;
                    }

                    const row = document.createElement('tr');
                    row.innerHTML = `
                        <td>${p.fecha || 'S/F'}</td>
                        <td>${p.codigo || 'S/N'}</td>
                        <td><strong>${nombreCompleto}</strong></td>
                        <td>S/ ${totalNum.toFixed(2)}</td>
                        <td style="color:${saldoNum > 0 ? '#dc2626' : '#16a34a'}; font-weight:bold;">
                            S/ ${saldoNum.toFixed(2)}
                        </td>
                        <td>
                            <button onclick="conmutarLibreta(${p.id})" class="btn-cambiar-fecha" style="background: #e2e8f0; padding: 5px 8px;"><i class="fas fa-book"></i> Libreta</button>
                            <button onclick="registrarCobro(${p.id})" class="btn-cambiar-fecha" style="background: #bbf7d0; color: #16a34a; padding: 5px 8px;"><i class="fas fa-hand-holding-usd"></i> Cobrar</button>
                            <button onclick="editarPrestamo(${p.id})" style="background:#f59e0b; color: white; border:none; padding: 5px 8px; border-radius:4px; cursor:pointer;"><i class="fas fa-edit"></i> Editar</button>
                            <button onclick="eliminarPrestamo(${p.id})" style="background:#ef4444; color: white; border:none; padding: 5px 8px; border-radius:4px; cursor:pointer;"><i class="fas fa-trash"></i></button>
                        </td>
                    `;
                    tbody.appendChild(row);

                    const rowHistorial = document.createElement('tr');
                    rowHistorial.id = `historial-${p.id}`;
                    rowHistorial.style.display = "none";
                    rowHistorial.innerHTML = `
                        <td colspan="6" style="padding:0; background:#fdfbf7;">
                            <div class="header-libreta"><i class="fas fa-journal-whills"></i> Libreta de Pagos - Frecuencia: ${p.frecuencia || 'Diario'} - Tel: ${p.telefono || 'S/T'}</div>
                            <div id="detallesLibreta-${p.id}"></div>
                        </td>
                    `;
                    tbody.appendChild(rowHistorial);
                }
            }
            cursor.continue();
        } else {
            if(document.getElementById('totalPorCobrar')) document.getElementById('totalPorCobrar').innerText = `S/ ${totalCalle.toFixed(2)}`;
            if(document.getElementById('numClientes')) document.getElementById('numClientes').innerText = prestamosActivos;
        }
    };
}

// ==========================================
// FUNCIONES DE PRÉSTAMOS Y LIBRETA
// ==========================================
function editarPrestamo(id) {
    const tx = db.transaction(["prestamos"], "readwrite");
    const store = tx.objectStore("prestamos");

    store.get(id).onsuccess = (e) => {
        const p = e.target.result;
        if (!p) return;

        let nNombre = prompt("Modificar NOMBRE:", p.nombre);
        if (nNombre === null) return; 
        let nApellido = prompt("Modificar APELLIDO:", p.apellido);
        if (nApellido === null) return;
        let nTel = prompt("Modificar TELÉFONO:", p.telefono);
        if (nTel === null) return;
        let nMonto = prompt("Modificar MONTO BASE:", p.montoBase);
        if (nMonto === null) return;
        let nInteres = prompt("Modificar INTERÉS (%):", p.interes);
        if (nInteres === null) return;

        p.nombre = nNombre.trim().toUpperCase();
        p.apellido = nApellido.trim().toUpperCase();
        p.telefono = nTel.trim();

        const m = parseFloat(nMonto) || 0;
        const i = parseFloat(nInteres) || 0;
        const cobrado = (parseFloat(p.totalInicial) || 0) - (parseFloat(p.saldoPendiente) || 0);

        const nuevoTotal = m + (m * (i / 100));
        p.montoBase = m;
        p.interes = i;
        p.totalInicial = nuevoTotal;
        p.saldoPendiente = Math.max(0, nuevoTotal - cobrado);

        store.put(p).onsuccess = () => {
            alert("Préstamo actualizado.");
            mostrarPrestamos();
            calcularCobranzaDiaria(); // <-- ACTUALIZA CAJA
        };
    };
}

function conmutarLibreta(id) {
    const fila = document.getElementById(`historial-${id}`);
    const div = document.getElementById(`detallesLibreta-${id}`);
    if (!fila || !div) return;

    if (fila.style.display === "none") {
        const tx = db.transaction(["prestamos"], "readonly");
        tx.objectStore("prestamos").get(id).onsuccess = (e) => {
            const p = e.target.result;
            let html = "";
            if (p.historial && p.historial.length > 0) {
                p.historial.forEach((h, index) => {
                    html += `
                        <div class="libreta-row">
                            <span><i class="fas fa-calendar-alt" style="color:#854d0e;"></i> <strong>${h.fechaPago || h.fecha || 'S/F'}</strong></span>
                            <span>Monto Pagado: <strong style="color:#10b981;">S/ ${parseFloat(h.monto).toFixed(2)}</strong></span>
                            <button onclick="corregirCuota(${p.id}, ${index})" class="btn-cambiar-fecha"><i class="fas fa-edit"></i></button>
                        </div>`;
                });
            } else {
                html = `<div style="padding:15px; color:#64748b; text-align:center;">Sin pagos.</div>`;
            }
            div.innerHTML = html;
            fila.style.display = "table-row";
        };
    } else {
        fila.style.display = "none";
    }
}

function registrarCobro(id) {
    const tx = db.transaction(["prestamos"], "readwrite");
    const store = tx.objectStore("prestamos");
    store.get(id).onsuccess = (e) => {
        const p = e.target.result;
        const saldo = parseFloat(p.saldoPendiente) || 0;
        let monto = prompt(`Monto a cobrar (Saldo restante: S/ ${saldo.toFixed(2)}):`);
        if (monto === null) return;
        monto = parseFloat(monto);
        if (isNaN(monto) || monto <= 0 || monto > saldo) return alert("Monto inválido.");
        
        // Pone la fecha de hoy de Perú automáticamente en el cuadro de cobro
        let fecha = prompt("Fecha:", obtenerFechaLocal());
        if (!fecha) return;

        p.saldoPendiente = saldo - monto;
        if (!p.historial) p.historial = [];
        p.historial.push({ monto: monto, fechaPago: fecha });
        
        store.put(p).onsuccess = () => {
            mostrarPrestamos();
            calcularCobranzaDiaria(); // <-- ACTUALIZA CAJA INMEDIATAMENTE
        };
    };
}

function corregirCuota(id, index) {
    const tx = db.transaction(["prestamos"], "readwrite");
    const store = tx.objectStore("prestamos");
    store.get(id).onsuccess = (e) => {
        const p = e.target.result;
        const viejo = parseFloat(p.historial[index].monto) || 0;
        const saldo = parseFloat(p.saldoPendiente) || 0;
        
        let nuevo = prompt("Modificar pago:", viejo);
        if (nuevo === null) return;
        nuevo = parseFloat(nuevo);
        if (isNaN(nuevo) || nuevo < 0) return alert("Monto no válido.");

        const dif = nuevo - viejo;
        if (saldo - dif < 0) return alert("El saldo quedaría negativo.");

        p.saldoPendiente = saldo - dif;
        p.historial[index].monto = nuevo;
        store.put(p).onsuccess = () => { 
            mostrarPrestamos();
            calcularCobranzaDiaria(); // <-- ACTUALIZA CAJA
            const fila = document.getElementById(`historial-${id}`);
            if(fila){ fila.style.display = "none"; conmutarLibreta(id); }
        };
    };
}

function eliminarPrestamo(id) {
    if (confirm("¿Eliminar préstamo?")) {
        db.transaction(["prestamos"], "readwrite").objectStore("prestamos").delete(id).onsuccess = () => {
            mostrarPrestamos();
            calcularCobranzaDiaria(); // <-- ACTUALIZA CAJA
        };
    }
}

const buscador = document.getElementById('buscador');
if (buscador) buscador.addEventListener('input', (e) => mostrarPrestamos(e.target.value));

// Backups y Restauración
function exportarJSON() {
    const tx = db.transaction(["prestamos", "gastos"], "readonly");
    const todosPrestamos = [];
    const todosGastos = [];
    tx.objectStore("prestamos").openCursor().onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) { todosPrestamos.push(cursor.value); cursor.continue(); }
        else {
            tx.objectStore("gastos").openCursor().onsuccess = (ev) => {
                const cursorG = ev.target.result;
                if (cursorG) { todosGastos.push(cursorG.value); cursorG.continue(); }
                else {
                    const prestamos = todosPrestamos.filter(x => x.categoria !== "AHORRO");
                    const ahorros = todosPrestamos.filter(x => x.categoria === "AHORRO");
                    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify({ prestamos, ahorros, gastos: todosGastos }, null, 2));
                    const dl = document.createElement('a');
                    dl.setAttribute("href", dataStr);
                    dl.setAttribute("download", `Backup_${obtenerFechaLocal()}.json`);
                    document.body.appendChild(dl); dl.click(); dl.remove();
                }
            };
        }
    };
}

function restaurarBaseDeDatos() {
    const file = document.getElementById('importarJsonFile')?.files[0];
    if (!file) return alert("Selecciona un archivo.");
    const lector = new FileReader();
    lector.onload = (e) => {
        try {
            const datos = JSON.parse(e.target.result);
            const tx = db.transaction(["prestamos", "gastos"], "readwrite");
            const storeP = tx.objectStore("prestamos");
            const storeG = tx.objectStore("gastos");
            storeP.clear(); storeG.clear();

            let prestamos = datos.prestamos || [];
            let ahorros = datos.ahorros || [];
            if(!datos.prestamos && !datos.ahorros && Array.isArray(datos)) {
                datos.forEach(d => (d.categoria || "").toUpperCase() === "AHORRO" ? ahorros.push(d) : prestamos.push(d));
            }

            [...prestamos].forEach(i => { delete i.id; i.categoria = "PRESTAMO"; storeP.add(i); });
            [...ahorros].forEach(i => { delete i.id; i.categoria = "AHORRO"; storeP.add(i); });
            if(datos.gastos) datos.gastos.forEach(g => { delete g.id; storeG.add(g); });

            tx.oncomplete = () => { alert("Restaurado con éxito."); location.reload(); };
        } catch(err) { alert("Error procesando JSON."); }
    };
    lector.readAsText(file);
}

// ==========================================
// CONTROL DE COBRANZA Y CAJA DIARIA GLOBAL
// ==========================================
function calcularCobranzaDiaria(fechaFiltro = "") {
    if (!fechaFiltro) {
        fechaFiltro = document.getElementById('fechaFiltroCaja')?.value || obtenerFechaLocal();
    }

    const elPrestamos = document.getElementById('cobranzaPrestamos');
    const elAhorros = document.getElementById('cobranzaAhorros');
    const elTotal = document.getElementById('cobranzaTotalDia');
    const elTablaCobranza = document.getElementById('tablaCuerpoCobranza');

    if (!db) return;

    let acumuladoPrestamos = 0;
    let acumuladoAhorros = 0;
    let acumuladoRetiros = 0;

    if (elTablaCobranza) elTablaCobranza.innerHTML = "";

    const tx = db.transaction(["prestamos"], "readonly");
    const store = tx.objectStore("prestamos");

    store.openCursor().onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
            const item = cursor.value;
            const nombreCompleto = `${item.nombre || ''} ${item.apellido || ''}`;

            if (item.categoria !== 'AHORRO') {
                if (item.historial && Array.isArray(item.historial)) {
                    item.historial.forEach(h => {
                        const fPago = h.fechaPago || h.fecha;
                        if (fPago === fechaFiltro) {
                            const m = parseFloat(h.monto) || 0;
                            acumuladoPrestamos += m;

                            if (elTablaCobranza) {
                                const row = document.createElement('tr');
                                row.style.borderBottom = "1px solid #f1f5f9";
                                row.innerHTML = `
                                    <td style="padding: 8px;">${item.codigo || 'S/N'}</td>
                                    <td style="padding: 8px;"><strong>${nombreCompleto}</strong></td>
                                    <td style="padding: 8px; color:#16a34a; font-weight:bold;">S/ ${m.toFixed(2)}</td>
                                    <td style="padding: 8px;"><span style="background:#bbf7d0; color:#15803d; padding:2px 6px; border-radius:4px; font-size:11px; font-weight:bold;">COBRO DE CUOTA</span></td>
                                `;
                                elTablaCobranza.appendChild(row);
                            }
                        }
                    });
                }
            } 
            else if (item.categoria === 'AHORRO') {
                if (item.historial && Array.isArray(item.historial)) {
                    item.historial.forEach(h => {
                        if (h.fecha === fechaFiltro) {
                            const m = parseFloat(h.monto) || 0;
                            
                            if (h.tipo === 'ABONO') {
                                acumuladoAhorros += m;
                                if (elTablaCobranza) {
                                    const row = document.createElement('tr');
                                    row.style.borderBottom = "1px solid #f1f5f9";
                                    row.innerHTML = `
                                        <td style="padding: 8px;">${item.dni || 'S/N'}</td>
                                        <td style="padding: 8px;"><strong>${nombreCompleto}</strong></td>
                                        <td style="padding: 8px; color:#2563eb; font-weight:bold;">S/ ${m.toFixed(2)}</td>
                                        <td style="padding: 8px;"><span style="background:#dbeafe; color:#1d4ed8; padding:2px 6px; border-radius:4px; font-size:11px; font-weight:bold;">DEPOSITÓ AHORRO</span></td>
                                    `;
                                    elTablaCobranza.appendChild(row);
                                }
                            } else if (h.tipo === 'RETIRO') {
                                acumuladoRetiros += m;
                                if (elTablaCobranza) {
                                    const row = document.createElement('tr');
                                    row.style.borderBottom = "1px solid #f1f5f9";
                                    row.innerHTML = `
                                        <td style="padding: 8px;">${item.dni || 'S/N'}</td>
                                        <td style="padding: 8px;"><strong>${nombreCompleto}</strong></td>
                                        <td style="padding: 8px; color:#ef4444; font-weight:bold;">- S/ ${m.toFixed(2)}</td>
                                        <td style="padding: 8px;"><span style="background:#fee2e2; color:#b91c1c; padding:2px 6px; border-radius:4px; font-size:11px; font-weight:bold;">RETIRO DE AHORRO</span></td>
                                    `;
                                    elTablaCobranza.appendChild(row);
                                }
                            }
                        }
                    });
                }
            }
            cursor.continue();
        } else {
            const totalEfectivoEntrante = acumuladoPrestamos + acumuladoAhorros - acumuladoRetiros;

            if (elPrestamos) elPrestamos.innerText = `S/ ${acumuladoPrestamos.toFixed(2)}`;
            if (elAhorros) elAhorros.innerText = `S/ ${acumuladoAhorros.toFixed(2)}`;
            if (elTotal) {
                elTotal.innerText = `S/ ${totalEfectivoEntrante.toFixed(2)}`;
                elTotal.style.color = totalEfectivoEntrante >= 0 ? "#b45309" : "#dc2626";
            }

            if (elTablaCobranza && elTablaCobranza.innerHTML === "") {
                elTablaCobranza.innerHTML = `<tr><td colspan="4" style="text-align:center; color:#94a3b8; padding: 15px;">No se registraron transacciones en esta fecha.</td></tr>`;
            }
        }
    };
}