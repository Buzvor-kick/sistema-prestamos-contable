// ¡AQUÍ ESTABA EL ERROR! AHORA APUNTA A LA BASE DE DATOS CORRECTA
const DB_NAME = "SistemaPrestamosContableDB";
const DB_VERSION = 1;

// Variables globales para usar en el modal y PDF
let datosPrestamosGlobal = [];
let todosLosGastosGlobal = []; 
let dbGlobal = null; 

// 1. Función para obtener fecha local (YYYY-MM-DD)
function getFechaLocal() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

// 2. Conexión a la Base de Datos
const request = indexedDB.open(DB_NAME, DB_VERSION);

request.onupgradeneeded = (e) => {
    const db = e.target.result;
    if (!db.objectStoreNames.contains("gastos")) {
        db.createObjectStore("gastos", { keyPath: "id", autoIncrement: true });
    }
};

request.onsuccess = (e) => {
    dbGlobal = e.target.result; 
    refrescarPantallaCierre(); 
};

// Función auxiliar para leer los datos actualizados y pintar la interfaz
function refrescarPantallaCierre() {
    if (!dbGlobal) return;
    const hoy = getFechaLocal();
    
    if (document.getElementById('fechaHoy')) {
        document.getElementById('fechaHoy').innerText = hoy;
    }

    const tx = dbGlobal.transaction(["prestamos", "gastos"], "readonly");
    const storeP = tx.objectStore("prestamos");
    const storeG = tx.objectStore("gastos");

    storeP.getAll().onsuccess = (e) => {
        datosPrestamosGlobal = e.target.result;
        storeG.getAll().onsuccess = (e) => {
            todosLosGastosGlobal = e.target.result; 
            filtrarYMostrar(datosPrestamosGlobal, todosLosGastosGlobal, hoy);
        };
    };
}

// 3. Lógica Principal: Filtrado y Cálculos
function filtrarYMostrar(prestamos, gastos, hoy) {
    let cobradoHoy = 0;
    let clientesPagaronSet = new Set();
    let desembolsadoHoy = 0;
    let gastosHoy = 0;

    const tbody = document.getElementById('tablaDesembolsos');
    if (tbody) tbody.innerHTML = '';

    prestamos.forEach(p => {
        if (p.historial) {
            p.historial.forEach(h => {
                // Busca tanto fechaPago como fecha por compatibilidad con tus JSON antiguos
                if (h.fechaPago === hoy || h.fecha === hoy) {
                    cobradoHoy += parseFloat(h.monto) || 0;
                    clientesPagaronSet.add(p.id);
                }
            });
        }
        if (p.fecha === hoy && p.categoria === 'PRESTAMO') {
            desembolsadoHoy += parseFloat(p.montoBase) || 0;
            if (tbody) {
                const row = document.createElement('tr');
                row.innerHTML = `<td style="padding: 8px 0; border-bottom: 1px solid #f1f5f9;">${p.nombre} ${p.apellido}</td><td style="padding: 8px 0; border-bottom: 1px solid #f1f5f9; font-weight:bold; color:#dc2626;">S/ ${(parseFloat(p.montoBase) || 0).toFixed(2)}</td>`;
                tbody.appendChild(row);
            }
        }
    });

    const tGastos = document.getElementById('tablaGastos');
    if(tGastos) tGastos.innerHTML = '';

    gastos.forEach(g => {
        if (g.fecha === hoy) {
            gastosHoy += parseFloat(g.monto) || 0;
            if(tGastos) {
                const rowG = document.createElement('tr');
                rowG.innerHTML = `<td style="padding: 8px 0; border-bottom: 1px solid #f1f5f9;">${g.motivo}</td><td style="padding: 8px 0; border-bottom: 1px solid #f1f5f9; font-weight:bold; color:#dc2626;">S/ ${(parseFloat(g.monto) || 0).toFixed(2)}</td>`;
                tGastos.appendChild(rowG);
            }
        }
    });

    const balanceNeto = cobradoHoy - desembolsadoHoy - gastosHoy;

    // Actualizar Tarjetas Superiores
    if(document.getElementById('totalCobrado')) document.getElementById('totalCobrado').innerText = `S/ ${cobradoHoy.toFixed(2)}`;
    if(document.getElementById('clientesPagaron')) document.getElementById('clientesPagaron').innerText = `${clientesPagaronSet.size} clientes pagaron`;
    if(document.getElementById('totalDesembolsado')) document.getElementById('totalDesembolsado').innerText = `S/ ${desembolsadoHoy.toFixed(2)}`;
    if(document.getElementById('nuevosPrestamos')) document.getElementById('nuevosPrestamos').innerText = `${prestamos.filter(p => p.fecha === hoy && p.categoria === 'PRESTAMO').length} nuevos`;
    if(document.getElementById('balanceNeto')) {
        const bal = document.getElementById('balanceNeto');
        bal.innerText = `S/ ${balanceNeto.toFixed(2)}`;
        bal.style.color = balanceNeto < 0 ? "#dc2626" : "#f59e0b";
    }

    // Actualizar Resumen Matemático Inferior
    if(document.getElementById('resumenCobros')) document.getElementById('resumenCobros').innerText = `S/ ${cobradoHoy.toFixed(2)}`;
    if(document.getElementById('resumenDesembolsos')) document.getElementById('resumenDesembolsos').innerText = `S/ ${desembolsadoHoy.toFixed(2)}`;
    if(document.getElementById('resumenGastos')) document.getElementById('resumenGastos').innerText = `S/ ${gastosHoy.toFixed(2)}`;
    if(document.getElementById('resumenFinal')) {
        const resFinal = document.getElementById('resumenFinal');
        resFinal.innerText = `S/ ${balanceNeto.toFixed(2)}`;
        resFinal.style.color = balanceNeto < 0 ? "#dc2626" : "#059669";
    }
}

// 4. Guardar el gasto diario desde el formulario
function guardarGasto(event) {
    if(event) event.preventDefault();

    const motivoInput = document.getElementById('motivoGasto');
    const montoInput = document.getElementById('montoGasto');

    if (!motivoInput || !montoInput) return;

    const motivo = motivoInput.value.trim();
    const monto = parseFloat(montoInput.value);

    if (motivo === "" || isNaN(monto) || monto <= 0) {
        alert("Por favor, ingrese un motivo válido y un monto mayor a 0.");
        return;
    }

    if (!dbGlobal) {
        alert("Error: No hay conexión con la base de datos.");
        return;
    }

    const nuevoGasto = {
        motivo: motivo.toUpperCase(),
        monto: monto,
        fecha: getFechaLocal()
    };

    const tx = dbGlobal.transaction(["gastos"], "readwrite");
    const store = tx.objectStore("gastos");

    store.add(nuevoGasto).onsuccess = () => {
        motivoInput.value = "";
        montoInput.value = "";
        refrescarPantallaCierre();
    };
}

// 5. Generación de PDF DETALLADO
function realizarCierre() {
    if(!confirm("¿Deseas confirmar el cierre de hoy y generar el reporte detallado?")) return;
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const hoy = getFechaLocal();
    let y = 20; 

    doc.setFontSize(16);
    doc.text("CIERRE DE CAJA DETALLADO", 105, y, { align: "center" });
    y += 10;
    doc.setFontSize(10);
    doc.text(`Fecha: ${hoy}`, 20, y);
    y += 10;

    // INGRESOS
    doc.setFontSize(12);
    doc.text("INGRESOS (Cobros y Ahorros):", 20, y);
    y += 7;
    doc.line(20, y, 190, y);
    y += 7;
    
    let totalIngresos = 0;
    datosPrestamosGlobal.forEach(p => {
        if(p.historial) {
            p.historial.forEach(h => {
                if (h.fechaPago === hoy || h.fecha === hoy) {
                    doc.text(`${p.nombre} ${p.apellido}: S/ ${parseFloat(h.monto).toFixed(2)}`, 20, y);
                    totalIngresos += parseFloat(h.monto) || 0;
                    y += 7;
                }
            });
        }
    });

    // DESEMBOLSOS
    y += 10;
    doc.text("SALIDAS (Desembolsos Préstamos):", 20, y);
    y += 7;
    doc.line(20, y, 190, y);
    y += 7;
    
    let totalDesembolsos = 0;
    datosPrestamosGlobal.forEach(p => {
        if (p.fecha === hoy && p.categoria === 'PRESTAMO') {
            doc.text(`${p.nombre} ${p.apellido}: S/ ${parseFloat(p.montoBase).toFixed(2)}`, 20, y);
            totalDesembolsos += parseFloat(p.montoBase) || 0;
            y += 7;
        }
    });

    // GASTOS PROPIOS
    y += 10;
    doc.text("GASTOS PROPIOS:", 20, y);
    y += 7;
    doc.line(20, y, 190, y);
    y += 7;

    let totalGastos = 0;
    todosLosGastosGlobal.forEach(g => {
        if (g.fecha === hoy) {
            doc.text(`${g.motivo}: S/ ${parseFloat(g.monto).toFixed(2)}`, 20, y);
            totalGastos += parseFloat(g.monto) || 0;
            y += 7;
        }
    });

    // RESUMEN FINAL
    y += 15;
    doc.setFontSize(14);
    doc.text("RESUMEN FINAL", 20, y);
    y += 7;
    doc.setFontSize(12);
    doc.text(`Total Ingresos: S/ ${totalIngresos.toFixed(2)}`, 20, y); y += 6;
    doc.text(`Total Salidas (Desembolsos): S/ ${totalDesembolsos.toFixed(2)}`, 20, y); y += 6;
    doc.text(`Total Gastos: S/ ${totalGastos.toFixed(2)}`, 20, y); y += 8;
    
    let balanceFinal = totalIngresos - totalDesembolsos - totalGastos;
    doc.setFontSize(14);
    doc.text(`BALANCE NETO: S/ ${balanceFinal.toFixed(2)}`, 20, y);

    doc.save(`Cierre_Detallado_${hoy}.pdf`);
}

// 6. Funcionalidad de Modal 
function abrirDetalle(tipo) {
    const modal = document.getElementById('modalDetalleCierre');
    const titulo = document.getElementById('tituloModal');
    const contenido = document.getElementById('contenidoModal');
    const hoy = getFechaLocal();
    
    if(!modal || !titulo || !contenido) return;
    
    modal.style.display = 'block';
    contenido.innerHTML = '';
    
    if (tipo === 'COBRO') {
        titulo.innerText = "Detalle de Ingresos";
        let html = '<ul style="list-style:none; padding:0; margin:0;">';
        let contador = 0;
        datosPrestamosGlobal.forEach(p => {
            if (p.historial) {
                p.historial.forEach(h => {
                    if (h.fechaPago === hoy || h.fecha === hoy) {
                        contador++;
                        html += `<li style="padding:12px; border-bottom:1px solid #eee; font-size:14px;">👤 <strong>${p.nombre} ${p.apellido}</strong> <span style="float:right; color:#16a34a; font-weight:bold;">S/ ${parseFloat(h.monto).toFixed(2)}</span></li>`;
                    }
                });
            }
        });
        html += '</ul>';
        contenido.innerHTML = contador > 0 ? html : "<p style='text-align:center;color:#94a3b8;padding:10px;'>Sin ingresos registrados hoy.</p>";
    } else if (tipo === 'DESEMBOLSO') {
        titulo.innerText = "Detalle de Desembolsos";
        let html = '<ul style="list-style:none; padding:0; margin:0;">';
        let contador = 0;
        datosPrestamosGlobal.filter(p => p.fecha === hoy && p.categoria === 'PRESTAMO').forEach(p => {
            contador++;
            html += `<li style="padding:12px; border-bottom:1px solid #eee; font-size:14px;">💵 <strong>${p.nombre} ${p.apellido}</strong> <span style="float:right; color:#dc2626; font-weight:bold;">S/ ${parseFloat(p.montoBase).toFixed(2)}</span></li>`;
        });
        html += '</ul>';
        contenido.innerHTML = contador > 0 ? html : "<p style='text-align:center;color:#94a3b8;padding:10px;'>Sin desembolsos hoy.</p>";
    }
}

function cerrarModalCierre() {
    const modal = document.getElementById('modalDetalleCierre');
    if(modal) modal.style.display = 'none';
}