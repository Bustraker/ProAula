package com.proaula.aula.Controller;

import java.util.List;
import jakarta.validation.Valid;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.proaula.aula.Entity.Bus;
import com.proaula.aula.Service.BusService;
import com.proaula.aula.dto.BusConsultaDto;
import com.proaula.aula.dto.BusResponseDto;
import com.proaula.aula.dto.BusRestRequest;
import com.proaula.aula.exception.AulaException;

@RestController
@RequestMapping("/api/buses")
public class BusRestController {
    @Autowired
    private BusService busService;

    @GetMapping
    public List<BusResponseDto> getAllBuses() {
        return busService.getAllBusResponses();
    }

    @GetMapping("/todos")
    public List<BusConsultaDto> getAllBusesWithRuta() {
        return busService.getBusConsultations();
    }

    @GetMapping("/{id}")
    public ResponseEntity<BusResponseDto> getBusById(@PathVariable Long id) {
        BusResponseDto bus = busService.getBusResponse(id);
        return bus != null ? ResponseEntity.ok(bus) : ResponseEntity.notFound().build();
    }

    @PostMapping
    public ResponseEntity<BusResponseDto> createBus(@Valid @RequestBody BusRestRequest request) {
        if (busService.existsByPlaca(request.getPlaca())) {
            throw new AulaException("Ya existe un bus registrado con esa placa.", "CONFLICT");
        }
        Bus bus = new Bus();
        applyAllowlistedFields(bus, request);
        try {
            return ResponseEntity.status(201).body(busService.saveBusResponse(bus));
        } catch (DataIntegrityViolationException ex) {
            throw new AulaException("Ya existe un bus registrado con esa placa o código interno.", "CONFLICT");
        }
    }

    @PutMapping("/{id}")
    public ResponseEntity<BusResponseDto> updateBus(@PathVariable Long id,
                                                    @Valid @RequestBody BusRestRequest request) {
        Bus existing = busService.getBusById(id);
        if (existing == null) {
            return ResponseEntity.notFound().build();
        }
        if (busService.existsByPlacaExcludingId(request.getPlaca(), id)) {
            throw new AulaException("Ya existe un bus registrado con esa placa.", "CONFLICT");
        }
        applyAllowlistedFields(existing, request);
        try {
            return ResponseEntity.ok(busService.saveBusResponse(existing));
        } catch (DataIntegrityViolationException ex) {
            throw new AulaException("Ya existe un bus registrado con esa placa o código interno.", "CONFLICT");
        }
    }

    private void applyAllowlistedFields(Bus target, BusRestRequest request) {
        target.setPlaca(request.getPlaca());
        target.setModelo(request.getModelo());
        target.setColor(request.getColor() != null ? request.getColor().trim() : null);
        target.setMarca(request.getMarca() != null ? request.getMarca().trim() : null);
        target.setCapacidadPasajeros(request.getCapacidadPasajeros());
        target.setAnio(request.getAnio());
        if (request.getEstado() != null) {
            target.setEstado(request.getEstado());
        } else if (target.getEstado() == null) {
            target.setEstado(Bus.Estado.ACTIVO);
        }
        target.setAccesibleMovilidadReducida(request.getAccesibleMovilidadReducida());
        if (request.getNivelOcupacionActual() != null) {
            target.setNivelOcupacionActual(request.getNivelOcupacionActual());
        } else if (target.getNivelOcupacionActual() == null) {
            target.setNivelOcupacionActual(Bus.NivelOcupacion.SIN_DATO);
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteBus(@PathVariable Long id) {
        if (busService.getBusResponse(id) == null) {
            return ResponseEntity.notFound().build();
        }
        if (busService.hasRelatedRecords(id)) {
            return ResponseEntity.status(HttpStatus.CONFLICT).build();
        }
        busService.deleteBus(id);
        return ResponseEntity.noContent().build();
    }
}