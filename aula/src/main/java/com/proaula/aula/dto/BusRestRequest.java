package com.proaula.aula.dto;

import com.proaula.aula.Entity.Bus;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class BusRestRequest {

    @NotBlank(message = "La placa es obligatoria.")
    @Size(max = 10, message = "La placa no puede superar 10 caracteres.")
    private String placa;

    @NotBlank(message = "El modelo es obligatorio.")
    @Size(max = 50, message = "El modelo no puede superar 50 caracteres.")
    private String modelo;

    @Size(max = 30, message = "El color no puede superar 30 caracteres.")
    private String color;

    @Size(max = 50, message = "La marca no puede superar 50 caracteres.")
    private String marca;

    @Min(value = 1, message = "La capacidad mínima es 1 pasajero.")
    @Max(value = 200, message = "La capacidad máxima es 200 pasajeros.")
    private Integer capacidadPasajeros;

    @Min(value = 1950, message = "El año debe ser válido.")
    @Max(value = 2100, message = "El año debe ser válido.")
    private Integer anio;

    private Bus.Estado estado;

    private Boolean accesibleMovilidadReducida;

    private Bus.NivelOcupacion nivelOcupacionActual;
}
