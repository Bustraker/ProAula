package com.proaula.aula.dto;

import com.proaula.aula.Entity.ContactoMensaje;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class ContactoMensajeDto {
    @NotBlank(message = "El nombre es obligatorio")
    @Size(max = 100, message = "El nombre no puede superar 100 caracteres")
    private String nombre;

    @NotBlank(message = "El apellido es obligatorio")
    @Size(max = 100, message = "El apellido no puede superar 100 caracteres")
    private String apellido;

    @NotBlank(message = "El teléfono es obligatorio")
    @Size(max = 30, message = "El teléfono no puede superar 30 caracteres")
    private String telefono;

    @NotBlank(message = "El email es obligatorio")
    @Email(message = "Debe ser una dirección de email válida")
    @Size(max = 150, message = "El email no puede superar 150 caracteres")
    private String email;

    @NotBlank(message = "El mensaje es obligatorio")
    @Size(max = 2000, message = "El mensaje no puede superar 2000 caracteres")
    private String mensaje;

    /** Converts the validated contact payload into a persistence entity. */
    public ContactoMensaje toEntity() {
        ContactoMensaje entity = new ContactoMensaje();
        entity.setNombre(trimOrNull(nombre));
        entity.setApellido(trimOrNull(apellido));
        entity.setTelefono(trimOrNull(telefono));
        entity.setEmail(trimOrNull(email));
        entity.setMensaje(trimOrNull(mensaje));
        return entity;
    }

    private String trimOrNull(String value) {
        return value == null ? null : value.trim();
    }
}
