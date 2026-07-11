/* ============================================================================
   SISTEMA DE CONTROL DE FECHAS DE VENCIMIENTO DE PRODUCTOS MÉDICOS
   Importaciones Médicas JOR S.A.C.
   Motor: Microsoft SQL Server
   Cubre las 8 épicas del Product Backlog:
     EP-01 Gestionar productos médicos
     EP-02 Gestionar lotes
     EP-03 Registrar fechas de vencimiento
     EP-04 Clasificar el estado de vigencia
     EP-05 Generar alertas preventivas
     EP-06 Consultar vencimientos
     EP-07 Generar reportes de vencimiento
     EP-08 Gestionar usuarios
   ============================================================================ */

IF DB_ID('ControlVencimientosJOR') IS NULL
BEGIN
    CREATE DATABASE ControlVencimientosJOR;
END
GO

USE ControlVencimientosJOR;
GO

/* ----------------------------------------------------------------------------
   EP-08 · GESTIONAR USUARIOS
---------------------------------------------------------------------------- */
IF OBJECT_ID('dbo.Usuarios', 'U') IS NOT NULL DROP TABLE dbo.Usuarios;
GO
CREATE TABLE dbo.Usuarios (
    id_usuario      INT IDENTITY(1,1) PRIMARY KEY,
    nombre_completo NVARCHAR(120)   NOT NULL,
    usuario         NVARCHAR(50)    NOT NULL UNIQUE,
    clave_hash      NVARCHAR(256)   NOT NULL,
    rol             NVARCHAR(20)    NOT NULL CHECK (rol IN ('Administrador','Almacenero')),
    estado          NVARCHAR(10)    NOT NULL DEFAULT 'Activo' CHECK (estado IN ('Activo','Inactivo')),
    fecha_creacion  DATETIME2       NOT NULL DEFAULT SYSDATETIME()
);
GO

/* ----------------------------------------------------------------------------
   EP-01 · GESTIONAR PRODUCTOS MÉDICOS
---------------------------------------------------------------------------- */
IF OBJECT_ID('dbo.Productos', 'U') IS NOT NULL DROP TABLE dbo.Productos;
GO
CREATE TABLE dbo.Productos (
    id_producto     INT IDENTITY(1,1) PRIMARY KEY,
    nombre          NVARCHAR(150)   NOT NULL,
    descripcion     NVARCHAR(500)   NULL,
    categoria       NVARCHAR(80)    NOT NULL CHECK (categoria IN ('Farmacéutico','Insumo médico','Dispositivo médico')),
    fabricante      NVARCHAR(120)   NULL,
    presentacion    NVARCHAR(80)    NULL,          -- caja, frasco, unidad, etc.
    estado          NVARCHAR(10)    NOT NULL DEFAULT 'Activo' CHECK (estado IN ('Activo','Inactivo')),
    fecha_registro  DATETIME2       NOT NULL DEFAULT SYSDATETIME()
);
GO

/* ----------------------------------------------------------------------------
   EP-02 / EP-03 · GESTIONAR LOTES + REGISTRAR FECHA DE VENCIMIENTO
   (la fecha de vencimiento se asocia directamente al lote, tal como
   describe el documento: "Asociar una fecha de vencimiento a cada lote")
---------------------------------------------------------------------------- */
IF OBJECT_ID('dbo.Lotes', 'U') IS NOT NULL DROP TABLE dbo.Lotes;
GO
CREATE TABLE dbo.Lotes (
    id_lote             INT IDENTITY(1,1) PRIMARY KEY,
    codigo_lote         NVARCHAR(40)   NOT NULL UNIQUE,
    id_producto         INT            NOT NULL FOREIGN KEY REFERENCES dbo.Productos(id_producto),
    cantidad            INT            NOT NULL CHECK (cantidad >= 0),
    fecha_ingreso       DATE           NOT NULL DEFAULT CAST(SYSDATETIME() AS DATE),
    fecha_vencimiento   DATE           NOT NULL,
    id_usuario_registro INT            NULL FOREIGN KEY REFERENCES dbo.Usuarios(id_usuario),
    CONSTRAINT CK_Lotes_Vencimiento CHECK (fecha_vencimiento > fecha_ingreso)
);
GO

/* ----------------------------------------------------------------------------
   EP-05 · GENERAR ALERTAS PREVENTIVAS
---------------------------------------------------------------------------- */
IF OBJECT_ID('dbo.ConfiguracionAlertas', 'U') IS NOT NULL DROP TABLE dbo.ConfiguracionAlertas;
GO
CREATE TABLE dbo.ConfiguracionAlertas (
    id_config       INT IDENTITY(1,1) PRIMARY KEY,
    dias_anticipacion INT NOT NULL DEFAULT 90   -- umbral "próximo a vencer"
);
INSERT INTO dbo.ConfiguracionAlertas (dias_anticipacion) VALUES (90);
GO

IF OBJECT_ID('dbo.Alertas', 'U') IS NOT NULL DROP TABLE dbo.Alertas;
GO
CREATE TABLE dbo.Alertas (
    id_alerta       INT IDENTITY(1,1) PRIMARY KEY,
    id_lote         INT            NOT NULL FOREIGN KEY REFERENCES dbo.Lotes(id_lote),
    fecha_generada  DATETIME2      NOT NULL DEFAULT SYSDATETIME(),
    mensaje         NVARCHAR(300)  NOT NULL,
    atendida        BIT            NOT NULL DEFAULT 0,
    fecha_atencion  DATETIME2      NULL
);
GO

/* ----------------------------------------------------------------------------
   EP-04 · CLASIFICAR EL ESTADO DE VIGENCIA
   Función escalar reutilizable + vista consolidada (también sirve para
   EP-06 Consultar vencimientos y EP-07 Generar reportes)
---------------------------------------------------------------------------- */
IF OBJECT_ID('dbo.fn_EstadoVigencia', 'FN') IS NOT NULL DROP FUNCTION dbo.fn_EstadoVigencia;
GO
CREATE FUNCTION dbo.fn_EstadoVigencia (@fecha_vencimiento DATE, @dias_anticipacion INT)
RETURNS NVARCHAR(20)
AS
BEGIN
    DECLARE @dias INT = DATEDIFF(DAY, CAST(SYSDATETIME() AS DATE), @fecha_vencimiento);
    DECLARE @estado NVARCHAR(20);
    IF @dias < 0 SET @estado = 'Vencido';
    ELSE IF @dias <= @dias_anticipacion SET @estado = 'Por vencer';
    ELSE SET @estado = 'Vigente';
    RETURN @estado;
END
GO

IF OBJECT_ID('dbo.vw_LotesVigencia', 'V') IS NOT NULL DROP VIEW dbo.vw_LotesVigencia;
GO
CREATE VIEW dbo.vw_LotesVigencia AS
SELECT
    l.id_lote,
    l.codigo_lote,
    p.id_producto,
    p.nombre            AS producto,
    p.categoria,
    p.fabricante,
    l.cantidad,
    l.fecha_ingreso,
    l.fecha_vencimiento,
    DATEDIFF(DAY, CAST(SYSDATETIME() AS DATE), l.fecha_vencimiento) AS dias_restantes,
    dbo.fn_EstadoVigencia(l.fecha_vencimiento,
        (SELECT TOP 1 dias_anticipacion FROM dbo.ConfiguracionAlertas)) AS estado_vigencia
FROM dbo.Lotes l
INNER JOIN dbo.Productos p ON p.id_producto = l.id_producto;
GO

/* ----------------------------------------------------------------------------
   EP-05 · Procedimiento para generar alertas de lotes "Por vencer"/"Vencido"
   que todavía no tengan una alerta pendiente
---------------------------------------------------------------------------- */
IF OBJECT_ID('dbo.sp_GenerarAlertas', 'P') IS NOT NULL DROP PROCEDURE dbo.sp_GenerarAlertas;
GO
CREATE PROCEDURE dbo.sp_GenerarAlertas
AS
BEGIN
    SET NOCOUNT ON;
    INSERT INTO dbo.Alertas (id_lote, mensaje)
    SELECT v.id_lote,
           CONCAT('El lote ', v.codigo_lote, ' de "', v.producto, '" está ',
                  LOWER(v.estado_vigencia), ' (', v.dias_restantes, ' días restantes).')
    FROM dbo.vw_LotesVigencia v
    WHERE v.estado_vigencia IN ('Por vencer','Vencido')
      AND NOT EXISTS (
          SELECT 1 FROM dbo.Alertas a
          WHERE a.id_lote = v.id_lote AND a.atendida = 0
      );
END
GO

/* ----------------------------------------------------------------------------
   EP-07 · Procedimiento para reporte de vencimientos por estado / rango
---------------------------------------------------------------------------- */
IF OBJECT_ID('dbo.sp_ReporteVencimientos', 'P') IS NOT NULL DROP PROCEDURE dbo.sp_ReporteVencimientos;
GO
CREATE PROCEDURE dbo.sp_ReporteVencimientos
    @estado     NVARCHAR(20) = NULL,   -- 'Vigente' | 'Por vencer' | 'Vencido' | NULL (todos)
    @fecha_ini  DATE = NULL,
    @fecha_fin  DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT *
    FROM dbo.vw_LotesVigencia
    WHERE (@estado IS NULL OR estado_vigencia = @estado)
      AND (@fecha_ini IS NULL OR fecha_vencimiento >= @fecha_ini)
      AND (@fecha_fin IS NULL OR fecha_vencimiento <= @fecha_fin)
    ORDER BY fecha_vencimiento ASC;
END
GO

/* ----------------------------------------------------------------------------
   DATOS DE PRUEBA (seed) — coherentes con los que trae el prototipo HTML/JS
---------------------------------------------------------------------------- */
INSERT INTO dbo.Usuarios (nombre_completo, usuario, clave_hash, rol) VALUES
('Administrador General', 'admin', 'admin123', 'Administrador'),
('Encargado de Almacén', 'almacenero', 'alm123', 'Almacenero');

INSERT INTO dbo.Productos (nombre, descripcion, categoria, fabricante, presentacion) VALUES
('Paracetamol 500mg', 'Analgésico y antipirético', 'Farmacéutico', 'Laboratorios Portugal', 'Caja x 100 tab.'),
('Amoxicilina 500mg', 'Antibiótico de amplio espectro', 'Farmacéutico', 'Laboratorios AC Farma', 'Caja x 100 cáps.'),
('Guantes de nitrilo', 'Guantes de examinación sin polvo', 'Insumo médico', 'Medisum S.A.', 'Caja x 100 un.'),
('Jeringas descartables 5ml', 'Jeringa estéril de un solo uso', 'Insumo médico', 'BD Perú', 'Bolsa x 50 un.'),
('Termómetro digital', 'Termómetro clínico digital', 'Dispositivo médico', 'Omron', 'Unidad');

INSERT INTO dbo.Lotes (codigo_lote, id_producto, cantidad, fecha_ingreso, fecha_vencimiento, id_usuario_registro) VALUES
('LT-2026-001', 1, 500, '2026-01-10', '2026-08-15', 2),
('LT-2026-002', 2, 300, '2026-02-05', '2026-07-30', 2),
('LT-2026-003', 3, 1000, '2026-03-01', '2027-03-01', 2),
('LT-2026-004', 4, 800, '2026-04-12', '2026-07-20', 2),
('LT-2026-005', 1, 200, '2026-05-01', '2026-06-05', 2);

EXEC dbo.sp_GenerarAlertas;
GO
