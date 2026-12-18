package com.proaula.aula.Repository;

import com.proaula.aula.Entity.Notificacion;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface NotificacionRepository extends JpaRepository<Notificacion, Long> {
    boolean existsByUsuario_Id(Long usuarioId);

    List<Notificacion> findByUsuarioIdOrderByIdDesc(Long usuarioId);
    List<Notificacion> findByUsuarioIdAndLeidoFalseOrderByIdDesc(Long usuarioId);
    List<Notificacion> findTop5ByUsuario_IdAndTipoOrderByIdDesc(Long usuarioId, String tipo);
    long countByUsuario_IdAndTipoAndLeidoFalse(Long usuarioId, String tipo);
    long countByUsuario_IdAndLeidoFalse(Long usuarioId);
    Optional<Notificacion> findByIdAndUsuario_IdAndTipo(Long id, Long usuarioId, String tipo);
    Optional<Notificacion> findByIdAndUsuario_Id(Long id, Long usuarioId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE Notificacion n SET n.leido = true, n.fechaLeido = :fechaLeido "
        + "WHERE n.usuario.id = :usuarioId AND (n.leido = false OR n.leido IS NULL)")
    int marcarTodasComoLeidas(@Param("usuarioId") Long usuarioId,
                              @Param("fechaLeido") LocalDateTime fechaLeido);
}
